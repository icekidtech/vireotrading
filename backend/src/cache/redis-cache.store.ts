import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { CacheStore } from './cache.store.js';

/**
 * The cache in Redis. A cache problem must never break the app, so a failed read counts as a miss and a
 * failed write is skipped (and logged once per outage); the provider is asked instead.
 */
export class RedisCacheStore implements CacheStore, OnApplicationShutdown {
  private readonly logger = new Logger(RedisCacheStore.name);
  private readonly redis: Redis;
  private failing = false;

  constructor(url: string) {
    this.redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false });
    // ioredis reports connection trouble as events; they are handled in noteFailure(), not thrown.
    this.redis.on('error', (error) => this.noteFailure(error));
    this.redis.on('ready', () => {
      if (this.failing) this.logger.log('Redis is back; caching resumed');
      this.failing = false;
    });
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.redis.get(key);
    } catch (error) {
      this.noteFailure(error);
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    try {
      await this.redis.set(key, value, 'EX', ttlSeconds);
    } catch (error) {
      this.noteFailure(error);
    }
  }

  async increment(key: string, ttlSeconds: number, by = 1): Promise<number> {
    try {
      const count = await this.redis.incrby(key, by);
      if (count === by) await this.redis.expire(key, ttlSeconds); // first use of this counter
      return count;
    } catch (error) {
      this.noteFailure(error);
      return 0; // cannot count, so do not block: the provider's own limit is the backstop
    }
  }

  async onApplicationShutdown() {
    await this.redis.quit().catch(() => this.redis.disconnect());
  }

  private noteFailure(error: unknown) {
    if (this.failing) return;
    this.failing = true;
    this.logger.warn(`Redis is not available, so market data is not cached: ${error instanceof Error ? error.message : 'unknown error'}`);
  }
}
