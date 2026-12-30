export type State = 'closed' | 'open' | 'half-open';
export class Breaker {
  state: State = 'closed';
  private failures = 0;
  private openedAt = 0;
  private threshold: number;
  private cooldownMs: number;
  constructor(threshold = 5, cooldownMs = 10_000) {
    this.threshold = threshold; this.cooldownMs = cooldownMs;
  }
  // In half-open state only one trial request is let through.
  tryAcquire(now = Date.now()) {
    if (this.state === 'closed') return true;
    if (this.state === 'open' && now - this.openedAt >= this.cooldownMs) {
      this.state = 'half-open';
      return true;
    }
    return false;
  }
  success() { this.state = 'closed'; this.failures = 0; }
  failure(now = Date.now()) {
    if (++this.failures >= this.threshold || this.state === 'half-open') {
      this.state = 'open'; this.openedAt = now;
    }
  }
}
