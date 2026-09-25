import { ApiError } from '../../api/client';
import type { SaveAnswerResponse } from '../../api/types';

export interface AnswerValue {
  selectedOptionIds: string[];
  text: string;
}

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'offline' | 'error';

interface PendingSave {
  answer: AnswerValue;
  seq: number;
}

export interface DraftStorage {
  load(): Record<string, PendingSave>;
  save(pending: Record<string, PendingSave>): void;
}

export interface AutosaveOptions {
  send: (questionId: string, answer: AnswerValue, seq: number) => Promise<SaveAnswerResponse>;
  onStatus: (status: SaveStatus) => void;
  /** The server no longer accepts answers (submitted or out of time). */
  onClosed: () => void;
  onServerTime?: (serverTime: string) => void;
  storage?: DraftStorage;
  /** Starting sequence, e.g. the highest seq the server already has. */
  initialSeq?: number;
  retryDelaysMs?: number[];
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

const DEFAULT_RETRY_DELAYS = [1000, 2000, 4000, 8000, 15000];

/**
 * Keeps answers flowing to the server without losing edits.
 *
 * - Each question has at most one request in flight; edits made meanwhile are
 *   sent right after it returns, so the latest value always wins.
 * - Every edit gets a strictly increasing sequence number. The server ignores
 *   saves older than what it has, which makes retries and reordering safe.
 * - Unsent edits are mirrored to storage so a refresh or crash does not lose them.
 * - Network and server errors retry with backoff; a 409 means the attempt is
 *   closed and saving stops.
 */
export class AutosaveQueue {
  private readonly pending = new Map<string, PendingSave>();
  private readonly inFlight = new Set<string>();
  private readonly timers = new Map<string, unknown>();
  private readonly retries = new Map<string, number>();
  private readonly waiters: (() => void)[] = [];
  private lastSeq: number;
  private closed = false;
  private status: SaveStatus = 'idle';

  constructor(private readonly options: AutosaveOptions) {
    this.lastSeq = options.initialSeq ?? 0;
    for (const [questionId, save] of Object.entries(options.storage?.load() ?? {})) {
      this.pending.set(questionId, save);
      this.lastSeq = Math.max(this.lastSeq, save.seq);
    }
  }

  /** Unsent edits recovered from storage, to be merged into the UI state. */
  recoveredDrafts(): Record<string, PendingSave> {
    return Object.fromEntries(this.pending);
  }

  /** Resends anything recovered from storage. */
  resume(): void {
    for (const questionId of this.pending.keys()) {
      this.schedule(questionId, 0);
    }
  }

  update(questionId: string, answer: AnswerValue, debounceMs: number): void {
    if (this.closed) {
      return;
    }
    this.pending.set(questionId, { answer, seq: this.nextSeq() });
    this.persist();
    this.setStatus('pending');
    this.schedule(questionId, debounceMs);
  }

  hasUnsaved(): boolean {
    return this.pending.size > 0;
  }

  /** Sends everything immediately and resolves once nothing is pending or in flight. */
  flushAll(): Promise<void> {
    for (const questionId of this.pending.keys()) {
      this.schedule(questionId, 0);
    }
    if (this.isSettled()) {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  close(): void {
    this.closed = true;
    for (const handle of this.timers.values()) {
      this.clearTimer(handle);
    }
    this.timers.clear();
    this.releaseWaiters();
  }

  private nextSeq(): number {
    this.lastSeq = Math.max(Date.now(), this.lastSeq + 1);
    return this.lastSeq;
  }

  private schedule(questionId: string, delayMs: number): void {
    const existing = this.timers.get(questionId);
    if (existing !== undefined) {
      this.clearTimer(existing);
    }
    this.timers.set(
      questionId,
      this.setTimer(() => {
        this.timers.delete(questionId);
        void this.send(questionId);
      }, delayMs),
    );
  }

  private async send(questionId: string): Promise<void> {
    if (this.closed || this.inFlight.has(questionId)) {
      return;
    }
    const item = this.pending.get(questionId);
    if (!item) {
      this.checkSettled();
      return;
    }

    this.inFlight.add(questionId);
    this.setStatus('saving');
    try {
      const response = await this.options.send(questionId, item.answer, item.seq);
      this.options.onServerTime?.(response.serverTime);
      this.retries.delete(questionId);
      // Only clear if nothing newer was typed while the request was in flight.
      if (this.pending.get(questionId)?.seq === item.seq) {
        this.pending.delete(questionId);
        this.persist();
      }
    } catch (error) {
      this.handleError(questionId, error);
    } finally {
      this.inFlight.delete(questionId);
    }

    if (this.closed) {
      return;
    }
    // Edits made while the request was in flight go out now; failed saves wait for their retry timer.
    if (this.pending.has(questionId) && !this.timers.has(questionId)) {
      this.schedule(questionId, 0);
    }
    if (this.pending.size === 0 && this.inFlight.size === 0) {
      this.setStatus('saved');
    }
    this.checkSettled();
  }

  private handleError(questionId: string, error: unknown): void {
    if (error instanceof ApiError && error.status === 409) {
      this.close();
      this.options.onClosed();
      return;
    }
    const retryable = !(error instanceof ApiError) || error.isNetworkError || error.status >= 500 || error.status === 429;
    if (!retryable) {
      // Validation errors will not succeed on retry; drop the edit instead of looping.
      this.pending.delete(questionId);
      this.persist();
      this.setStatus('error');
      return;
    }
    const attempt = this.retries.get(questionId) ?? 0;
    const delays = this.options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS;
    this.retries.set(questionId, attempt + 1);
    this.setStatus(error instanceof ApiError && error.isNetworkError ? 'offline' : 'error');
    this.schedule(questionId, delays[Math.min(attempt, delays.length - 1)]);
  }

  private persist(): void {
    this.options.storage?.save(Object.fromEntries(this.pending));
  }

  private setStatus(status: SaveStatus): void {
    if (status !== this.status) {
      this.status = status;
      this.options.onStatus(status);
    }
  }

  private isSettled(): boolean {
    return this.closed || (this.pending.size === 0 && this.inFlight.size === 0);
  }

  private checkSettled(): void {
    if (this.isSettled()) {
      this.releaseWaiters();
    }
  }

  private releaseWaiters(): void {
    while (this.waiters.length) {
      this.waiters.shift()!();
    }
  }

  private setTimer(fn: () => void, ms: number): unknown {
    return (this.options.setTimer ?? setTimeout)(fn, ms);
  }

  private clearTimer(handle: unknown): void {
    (this.options.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>)))(handle);
  }
}

export function localDraftStorage(attemptId: string): DraftStorage {
  const key = `examly.drafts.${attemptId}`;
  return {
    load: () => {
      try {
        return JSON.parse(localStorage.getItem(key) ?? '{}');
      } catch {
        return {};
      }
    },
    save: (pending) => {
      try {
        if (Object.keys(pending).length === 0) {
          localStorage.removeItem(key);
        } else {
          localStorage.setItem(key, JSON.stringify(pending));
        }
      } catch {
        // Storage full or unavailable: the server copy is still authoritative.
      }
    },
  };
}
