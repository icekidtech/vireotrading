import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { CACHE_STORE } from './cache.store.js';
import { MARKET_PROVIDERS, MarketDataService } from './market-data.service.js';
import { MarketDataController } from './market-data.controller.js';
import type { MarketDataProvider } from './market-data.types.js';
import { AlpacaProvider } from './providers/alpaca.provider.js';
import { TwelveDataProvider } from './providers/twelvedata.provider.js';
import { RedisCacheStore } from './redis-cache.store.js';

@Module({
  controllers: [MarketDataController],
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
    MarketDataService,
  ],
  exports: [MarketDataService],
})
export class MarketDataModule {}
