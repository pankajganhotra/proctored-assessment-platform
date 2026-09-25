import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import type { RecordEventsResponse } from '../../api/types';
import { EventBatcher } from './event-batcher';

const response = (violationCount: number): RecordEventsResponse => ({
  accepted: 1,
  violationCount,
  maxViolations: 0,
  remainingViolations: null,
  attemptSubmitted: false,
  serverTime: new Date().toISOString(),
});

describe('EventBatcher', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('batches events recorded close together', async () => {
    const send = vi.fn().mockResolvedValue(response(2));
    const batcher = new EventBatcher({ send, onResponse: vi.fn(), onClosed: vi.fn(), flushDelayMs: 500 });

    batcher.record('tab_switch');
    batcher.record('copy_attempt');
    await vi.advanceTimersByTimeAsync(500);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].map((e: { type: string }) => e.type)).toEqual(['tab_switch', 'copy_attempt']);
  });

  it('drops repeats of the same event inside the dedupe window', () => {
    let now = 0;
    const batcher = new EventBatcher({
      send: vi.fn(),
      onResponse: vi.fn(),
      onClosed: vi.fn(),
      dedupeWindowMs: 1000,
      now: () => now,
    });

    expect(batcher.record('paste_attempt')).toBe(true);
    now = 400;
    expect(batcher.record('paste_attempt')).toBe(false);
    now = 1500;
    expect(batcher.record('paste_attempt')).toBe(true);
    expect(batcher.size).toBe(2);
  });

  it('keeps events and retries when the network fails', async () => {
    const send = vi.fn().mockRejectedValueOnce(new ApiError(0, 'offline')).mockResolvedValue(response(1));
    const onResponse = vi.fn();
    const batcher = new EventBatcher({ send, onResponse, onClosed: vi.fn(), flushDelayMs: 0 });

    batcher.record('tab_switch');
    await vi.advanceTimersByTimeAsync(0);
    expect(batcher.size).toBe(1);

    await vi.advanceTimersByTimeAsync(2000);
    expect(onResponse).toHaveBeenCalledWith(expect.objectContaining({ violationCount: 1 }));
    expect(batcher.size).toBe(0);
  });

  it('stops when the attempt has been closed', async () => {
    const onClosed = vi.fn();
    const batcher = new EventBatcher({
      send: vi.fn().mockRejectedValue(new ApiError(409, 'closed')),
      onResponse: vi.fn(),
      onClosed,
      flushDelayMs: 0,
    });

    batcher.record('tab_switch');
    await vi.advanceTimersByTimeAsync(0);

    expect(onClosed).toHaveBeenCalled();
    expect(batcher.record('copy_attempt')).toBe(false);
  });
});
