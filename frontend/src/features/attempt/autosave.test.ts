import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import type { SaveAnswerResponse } from '../../api/types';
import { AutosaveQueue, type AnswerValue, type DraftStorage } from './autosave';

const answer = (text: string): AnswerValue => ({ selectedOptionIds: [], text });
const ok = (questionId: string, seq: number): SaveAnswerResponse => ({
  questionId,
  applied: true,
  seq,
  savedAt: new Date().toISOString(),
  serverTime: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
});

function memoryStorage(initial = {}): DraftStorage & { data: Record<string, unknown> } {
  const store = { data: initial as Record<string, unknown> };
  return {
    get data() {
      return store.data;
    },
    load: () => store.data as ReturnType<DraftStorage['load']>,
    save: (pending) => {
      store.data = pending;
    },
  };
}

describe('AutosaveQueue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('debounces rapid edits into a single save of the latest value', async () => {
    const send = vi.fn((id: string, _a: AnswerValue, seq: number) => Promise.resolve(ok(id, seq)));
    const queue = new AutosaveQueue({ send, onStatus: vi.fn(), onClosed: vi.fn() });

    queue.update('q1', answer('h'), 500);
    queue.update('q1', answer('he'), 500);
    queue.update('q1', answer('hello'), 500);
    await vi.advanceTimersByTimeAsync(500);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toEqual(answer('hello'));
    expect(queue.hasUnsaved()).toBe(false);
  });

  it('uses strictly increasing sequence numbers', async () => {
    const send = vi.fn((id: string, _a: AnswerValue, seq: number) => Promise.resolve(ok(id, seq)));
    const queue = new AutosaveQueue({ send, onStatus: vi.fn(), onClosed: vi.fn(), initialSeq: Date.now() + 10_000 });

    queue.update('q1', answer('a'), 0);
    await vi.advanceTimersByTimeAsync(0);
    queue.update('q1', answer('b'), 0);
    await vi.advanceTimersByTimeAsync(0);

    const [first, second] = send.mock.calls.map((call) => call[2]);
    expect(second).toBeGreaterThan(first);
    expect(first).toBeGreaterThan(Date.now());
  });

  it('sends an edit made while a save is in flight once it completes', async () => {
    let resolveFirst!: (value: SaveAnswerResponse) => void;
    const send = vi
      .fn()
      .mockImplementationOnce(() => new Promise<SaveAnswerResponse>((resolve) => (resolveFirst = resolve)))
      .mockImplementation((id: string, _a: AnswerValue, seq: number) => Promise.resolve(ok(id, seq)));
    const queue = new AutosaveQueue({ send, onStatus: vi.fn(), onClosed: vi.fn() });

    queue.update('q1', answer('first'), 0);
    await vi.advanceTimersByTimeAsync(0);
    queue.update('q1', answer('second'), 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);

    resolveFirst(ok('q1', 1));
    await vi.advanceTimersByTimeAsync(0);

    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][1]).toEqual(answer('second'));
  });

  it('retries network failures with backoff and keeps the draft meanwhile', async () => {
    const storage = memoryStorage();
    const onStatus = vi.fn();
    const send = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(0, 'offline'))
      .mockImplementation((id: string, _a: AnswerValue, seq: number) => Promise.resolve(ok(id, seq)));
    const queue = new AutosaveQueue({ send, onStatus, onClosed: vi.fn(), storage, retryDelaysMs: [1000] });

    queue.update('q1', answer('x'), 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(onStatus).toHaveBeenLastCalledWith('offline');
    expect(Object.keys(storage.data)).toEqual(['q1']);

    await vi.advanceTimersByTimeAsync(1000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(onStatus).toHaveBeenLastCalledWith('saved');
    expect(storage.data).toEqual({});
  });

  it('stops and reports when the attempt is closed', async () => {
    const onClosed = vi.fn();
    const send = vi.fn().mockRejectedValue(new ApiError(409, 'already submitted'));
    const queue = new AutosaveQueue({ send, onStatus: vi.fn(), onClosed });

    queue.update('q1', answer('x'), 0);
    await vi.advanceTimersByTimeAsync(0);
    queue.update('q1', answer('y'), 0);
    await vi.advanceTimersByTimeAsync(5000);

    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('recovers unsent drafts from storage and resends them', async () => {
    const storage = memoryStorage({ q7: { answer: answer('draft'), seq: 42 } });
    const send = vi.fn((id: string, _a: AnswerValue, seq: number) => Promise.resolve(ok(id, seq)));
    const queue = new AutosaveQueue({ send, onStatus: vi.fn(), onClosed: vi.fn(), storage });

    expect(queue.recoveredDrafts()).toEqual({ q7: { answer: answer('draft'), seq: 42 } });
    queue.resume();
    await vi.advanceTimersByTimeAsync(0);

    expect(send).toHaveBeenCalledWith('q7', answer('draft'), 42);
  });

  it('flushAll resolves after pending saves complete', async () => {
    const send = vi.fn((id: string, _a: AnswerValue, seq: number) => Promise.resolve(ok(id, seq)));
    const queue = new AutosaveQueue({ send, onStatus: vi.fn(), onClosed: vi.fn() });

    queue.update('q1', answer('a'), 10_000);
    queue.update('q2', answer('b'), 10_000);
    const flushed = queue.flushAll();
    await vi.advanceTimersByTimeAsync(0);
    await flushed;

    expect(send).toHaveBeenCalledTimes(2);
    expect(queue.hasUnsaved()).toBe(false);
  });
});
