import type { ClockPort, RateLimiterPort } from '../../../core/ports/outbound';

export class SlidingWindowRateLimiterAdapter implements RateLimiterPort {
  private readonly buckets = new Map<string, number[]>();

  constructor(private readonly clock: ClockPort) {}

  isAllowed(key: string, maxRequests: number, windowMs: number): boolean {
    const now = this.clock.nowMs();
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((ts) => now - ts < windowMs);

    if (active.length >= maxRequests) {
      this.buckets.set(key, active);
      return false;
    }

    active.push(now);
    this.buckets.set(key, active);
    return true;
  }
}
