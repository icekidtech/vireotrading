import type { CacheStore } from '../../src/cache/cache.store.js';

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

  /** Atomic, like Redis' INCRBY: nothing can happen between reading the count and writing the new one. */
  async increment(key: string, ttlSeconds: number, by = 1) {
    const existing = this.values.get(key);
    const live = existing && existing.expiresAt > Date.now() ? existing : undefined;
    const current = Number(live?.value ?? 0) + by;
    this.values.set(key, { value: String(current), expiresAt: live?.expiresAt ?? Date.now() + ttlSeconds * 1000 });
    return current;
  }

  clear() {
    this.values.clear();
  }
}
