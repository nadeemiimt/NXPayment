/** Small in-memory limiter. Enough for one API process, which is how NXPayment is installed. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number
  ) {}

  private recent(key: string): number[] {
    const since = Date.now() - this.windowMs;
    return (this.hits.get(key) ?? []).filter((t) => t > since);
  }

  isBlocked(key: string): boolean {
    return this.recent(key).length >= this.max;
  }

  hit(key: string): void {
    if (this.hits.size > 10_000) this.hits.clear();
    this.hits.set(key, [...this.recent(key), Date.now()]);
  }
}
