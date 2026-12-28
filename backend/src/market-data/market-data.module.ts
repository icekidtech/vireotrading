import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { CacheModule } from '../cache/cache.module.js';
import { MARKET_PROVIDERS, MarketDataService, PROVIDER_CALLS_PER_DAY, PROVIDER_CALLS_PER_MINUTE } from './market-data.service.js';
import { twelveDataKeyReport, twelveDataKeys, type TwelveDataKeyEnv } from './provider-keys.js';
import { MarketDataController } from './market-data.controller.js';
import { QuotesService } from './quotes.service.js';
import type { MarketDataProvider } from './market-data.types.js';
import { AlpacaProvider } from './providers/alpaca.provider.js';
import { TwelveDataProvider } from './providers/twelvedata.provider.js';
import { AlpacaFeed } from './live/alpaca-feed.js';
import { LiveController } from './live/live.controller.js';
import { LiveFeedService } from './live/live-feed.service.js';
import { onFunctionHost } from '../runtime.js';
import { LIVE_FEEDS, type LiveFeed, type SocketLike } from './live/live.types.js';
import { TwelveDataFeed } from './live/twelvedata-feed.js';

const twelveEnv = (config: ConfigService<Env, true>): TwelveDataKeyEnv => ({
  TWELVE_DATA_API_KEY: config.get('TWELVE_DATA_API_KEY', { infer: true }),
  TWELVE_DATA_API_KEY_2: config.get('TWELVE_DATA_API_KEY_2', { infer: true }),
  TWELVE_DATA_API_KEY_3: config.get('TWELVE_DATA_API_KEY_3', { infer: true }),
});

@Module({
  imports: [CacheModule],
  controllers: [MarketDataController, LiveController],
  providers: [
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

        // Twelve Data: up to three keys. Green for each one set, yellow for each missing; the server starts either way.
        const twelveKeys = twelveDataKeys(twelveEnv(config));
        for (const line of twelveDataKeyReport(twelveKeys, PROVIDER_CALLS_PER_MINUTE.twelvedata, PROVIDER_CALLS_PER_DAY.twelvedata ?? 0)) {
          if (line.level === 'error') logger.error(line.text);
          else if (line.level === 'warn') logger.warn(line.text);
          else logger.log(line.text);
        }
        if (twelveKeys.length > 0) providers.push(new TwelveDataProvider(twelveKeys));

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
        // A function cannot hold a provider's price connection open (it would stop between requests, and every copy would open its own, which the providers refuse). Without feeds, live prices are reported as unavailable and charts use the stored prices.
        if (onFunctionHost()) return feeds;
        const alpacaKeyId = config.get('ALPACA_API_KEY_ID', { infer: true });
        const alpacaSecret = config.get('ALPACA_API_SECRET_KEY', { infer: true });
        if (alpacaKeyId && alpacaSecret) feeds.push(new AlpacaFeed({ keyId: alpacaKeyId, secretKey: alpacaSecret }, open));
        // One live connection is enough, so it uses the first key that is set.
        const twelveKey = twelveDataKeys(twelveEnv(config))[0]?.key;
        if (twelveKey) feeds.push(new TwelveDataFeed(twelveKey, open));
        return feeds;
      },
    },
    MarketDataService,
    LiveFeedService,
    QuotesService,
  ],
  exports: [MarketDataService],
})
export class MarketDataModule {}
