/** Where market data is cached between requests. Redis in the app; a plain in-memory copy in tests. */
export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  /** Adds `by` to a counter that disappears after `ttlSeconds` from when it was created. Returns the new count. */
  increment(key: string, ttlSeconds: number, by?: number): Promise<number>;
}

export const CACHE_STORE = Symbol('CACHE_STORE');
