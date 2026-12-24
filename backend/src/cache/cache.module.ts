import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { CACHE_STORE } from './cache.store.js';
import { RedisCacheStore } from './redis-cache.store.js';

/** The Redis cache, shared by whatever needs it (market data, drawing write limits). One connection for the whole app. */
@Module({
  providers: [
    {
      provide: CACHE_STORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => new RedisCacheStore(config.get('REDIS_URL', { infer: true })),
    },
  ],
  exports: [CACHE_STORE],
})
export class CacheModule {}
