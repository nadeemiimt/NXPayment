/** Small in-memory counter. One API process serves one shop, so no shared store is needed. */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number
  ) {}

  blocked(key: string): boolean {
    const h = this.hits.get(key);
    return !!h && h.resetAt > Date.now() && h.count >= this.max;
  }

  /** Count one hit. Returns false when the key is over its limit. */
  hit(key: string): boolean {
    const now = Date.now();
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    }
    const h = this.hits.get(key);
    if (!h || h.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return this.max >= 1;
    }
    h.count += 1;
    return h.count <= this.max;
  }

  clear(key: string) {
    this.hits.delete(key);
  }
}
