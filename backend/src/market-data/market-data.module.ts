import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { CACHE_STORE } from './cache.store.js';
import { MARKET_PROVIDERS, MarketDataService } from './market-data.service.js';
import { MarketDataController } from './market-data.controller.js';
import type { MarketDataProvider } from './market-data.types.js';
import { AlpacaProvider } from './providers/alpaca.provider.js';
import { TwelveDataProvider } from './providers/twelvedata.provider.js';
import { AlpacaFeed } from './live/alpaca-feed.js';
import { LiveController } from './live/live.controller.js';
import { LiveFeedService } from './live/live-feed.service.js';
import { LIVE_FEEDS, type LiveFeed, type SocketLike } from './live/live.types.js';
import { TwelveDataFeed } from './live/twelvedata-feed.js';
import { RedisCacheStore } from './redis-cache.store.js';

@Module({
  controllers: [MarketDataController, LiveController],
  providers: [
    {
      provide: CACHE_STORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => new RedisCacheStore(config.get('REDIS_URL', { infer: true })),
    },
    {
      provide: MARKET_PROVIDERS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): MarketDataProvider[] => {
        const logger = new Logger('MarketData');
        const providers: MarketDataProvider[] = [];

        const alpacaKeyId = config.get('ALPACA_API_KEY_ID', { infer: true });
        const alpacaSecret = config.get('ALPACA_API_SECRET_KEY', { infer: true });
        if (alpacaKeyId && alpacaSecret) providers.push(new AlpacaProvider({ keyId: alpacaKeyId, secretKey: alpacaSecret }));
        else logger.warn('Alpaca keys are not set: BTC candles are unavailable');

        const twelveKey = config.get('TWELVE_DATA_API_KEY', { infer: true });
        if (twelveKey) providers.push(new TwelveDataProvider(twelveKey));
        else logger.warn('TWELVE_DATA_API_KEY is not set: gold candles are unavailable');

        return providers;
      },
    },
    {
      provide: LIVE_FEEDS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): LiveFeed[] => {
        // Node's built-in WebSocket; the feeds only use the small part described by SocketLike.
        const open = (url: string) => new WebSocket(url) as unknown as SocketLike;
        const feeds: LiveFeed[] = [];
        const alpacaKeyId = config.get('ALPACA_API_KEY_ID', { infer: true });
        const alpacaSecret = config.get('ALPACA_API_SECRET_KEY', { infer: true });
        if (alpacaKeyId && alpacaSecret) feeds.push(new AlpacaFeed({ keyId: alpacaKeyId, secretKey: alpacaSecret }, open));
        const twelveKey = config.get('TWELVE_DATA_API_KEY', { infer: true });
        if (twelveKey) feeds.push(new TwelveDataFeed(twelveKey, open));
        return feeds;
      },
    },
    MarketDataService,
    LiveFeedService,
  ],
  exports: [MarketDataService],
})
export class MarketDataModule {}
