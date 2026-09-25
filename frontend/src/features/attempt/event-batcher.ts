import { ApiError } from '../../api/client';
import type { ProctoringEventType, RecordEventsResponse } from '../../api/types';

export interface QueuedEvent {
  type: ProctoringEventType;
  occurredAt: string;
  details?: string;
}

export interface EventBatcherOptions {
  send: (events: QueuedEvent[]) => Promise<RecordEventsResponse>;
  onResponse: (response: RecordEventsResponse) => void;
  onClosed: () => void;
  flushDelayMs?: number;
  /** Repeats of the same event type inside this window are treated as one. */
  dedupeWindowMs?: number;
  now?: () => number;
}

const MAX_BATCH = 50;

/**
 * Collects proctoring events and ships them in small batches. Events are kept
 * until the server acknowledges them, so going offline delays reporting but
 * does not drop anything.
 */
export class EventBatcher {
  private queue: QueuedEvent[] = [];
  private readonly lastSeen = new Map<ProctoringEventType, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sending = false;
  private closed = false;
  private failures = 0;

  constructor(private readonly options: EventBatcherOptions) {}

  /** Returns false when the event was dropped as a duplicate. */
  record(type: ProctoringEventType, details?: string): boolean {
    if (this.closed) {
      return false;
    }
    const now = (this.options.now ?? Date.now)();
    const previous = this.lastSeen.get(type);
    if (previous !== undefined && now - previous < (this.options.dedupeWindowMs ?? 1000)) {
      return false;
    }
    this.lastSeen.set(type, now);
    this.queue.push({ type, occurredAt: new Date(now).toISOString(), details });
    this.scheduleFlush(this.options.flushDelayMs ?? 800);
    return true;
  }

  close(): void {
    this.closed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  get size(): number {
    return this.queue.length;
  }

  async flush(): Promise<void> {
    if (this.sending || this.closed || this.queue.length === 0) {
      return;
    }
    this.sending = true;
    const batch = this.queue.slice(0, MAX_BATCH);
    try {
      const response = await this.options.send(batch);
      this.queue = this.queue.slice(batch.length);
      this.failures = 0;
      this.options.onResponse(response);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        this.close();
        this.options.onClosed();
        return;
      }
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429) {
        // The batch itself is invalid; retrying would fail forever.
        this.queue = this.queue.slice(batch.length);
      } else {
        this.failures += 1;
      }
    } finally {
      this.sending = false;
    }
    if (this.queue.length > 0) {
      this.scheduleFlush(Math.min(15_000, 1000 * 2 ** this.failures));
    }
  }

  private scheduleFlush(delayMs: number): void {
    if (this.timer || this.closed) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, delayMs);
  }
}
