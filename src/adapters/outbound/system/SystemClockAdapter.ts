import type { ClockPort } from '../../../core/ports/outbound';

export class SystemClockAdapter implements ClockPort {
  nowMs(): number {
    return Date.now();
  }

  nowIso(): string {
    return new Date().toISOString();
  }

  nowUtcString(): string {
    return new Date().toUTCString();
  }
}
