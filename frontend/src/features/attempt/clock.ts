/**
 * The deadline comes from the server, and the client clock may be wrong by
 * minutes. We measure the offset between the two once per response and
 * count down against server time instead of trusting Date.now().
 */
export function clockOffset(serverTime: string, requestStartedAt: number, responseReceivedAt: number): number {
  // Assume the server stamped the response halfway through the round trip.
  const midpoint = requestStartedAt + (responseReceivedAt - requestStartedAt) / 2;
  return new Date(serverTime).getTime() - midpoint;
}

export function remainingMs(expiresAt: string, offsetMs: number, now: number = Date.now()): number {
  return Math.max(0, new Date(expiresAt).getTime() - (now + offsetMs));
}

export type TimerTone = 'normal' | 'warning' | 'critical';

export function timerTone(msLeft: number): TimerTone {
  if (msLeft <= 60_000) {
    return 'critical';
  }
  if (msLeft <= 5 * 60_000) {
    return 'warning';
  }
  return 'normal';
}
