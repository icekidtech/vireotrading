import type { CacheStore } from '../../src/market-data/cache.store.js';

/** A cache held in memory, for tests. Honours expiry, like Redis. */
export class InMemoryCacheStore implements CacheStore {
  private readonly values = new Map<string, { value: string; expiresAt: number }>();

  async get(key: string) {
    const entry = this.values.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.values.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number) {
    this.values.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async increment(key: string, ttlSeconds: number, by = 1) {
    const current = Number((await this.get(key)) ?? 0) + by;
    const existing = this.values.get(key);
    this.values.set(key, { value: String(current), expiresAt: existing?.expiresAt ?? Date.now() + ttlSeconds * 1000 });
    return current;
  }

  clear() {
    this.values.clear();
  }
}
