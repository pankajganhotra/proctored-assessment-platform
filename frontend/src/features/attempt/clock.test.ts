import { describe, expect, it } from 'vitest';
import { clockOffset, remainingMs, timerTone } from './clock';

describe('clock', () => {
  it('measures the server offset against the middle of the round trip', () => {
    // Client clock is 10s behind; request took 200ms.
    const serverTime = new Date(10_100 + 10_000).toISOString();
    expect(clockOffset(serverTime, 10_000, 10_200)).toBe(10_000);
  });

  it('counts down against server time rather than the local clock', () => {
    const expiresAt = new Date(100_000).toISOString();
    // Local clock says 50s, but it is 20s slow: server time is 70s.
    expect(remainingMs(expiresAt, 20_000, 50_000)).toBe(30_000);
  });

  it('never goes negative', () => {
    expect(remainingMs(new Date(0).toISOString(), 0, 5_000)).toBe(0);
  });

  it('escalates the tone near the deadline', () => {
    expect(timerTone(10 * 60_000)).toBe('normal');
    expect(timerTone(4 * 60_000)).toBe('warning');
    expect(timerTone(30_000)).toBe('critical');
  });
});
