import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheModule } from '../cache/cache.module.js';
import type { Env } from '../config/env.js';
import { MarketDataModule } from '../market-data/market-data.module.js';
import { AiController } from './ai.controller.js';
import { createProviders, type AiProvider } from './ai.providers.js';
import { AI_PROVIDERS, AiService } from './ai.service.js';

@Module({
  imports: [CacheModule, MarketDataModule],
  controllers: [AiController],
  providers: [
    {
      provide: AI_PROVIDERS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): AiProvider[] => {
        const read = <K extends keyof Env>(key: K) => config.get(key, { infer: true }) as Env[K];
        const providers = createProviders({
          AI_PROVIDERS: read('AI_PROVIDERS'),
          GROQ_API_KEY: read('GROQ_API_KEY'),
          GROQ_MODEL: read('GROQ_MODEL'),
          OPENAI_API_KEY: read('OPENAI_API_KEY'),
          OPENAI_MODEL: read('OPENAI_MODEL'),
          ANTHROPIC_API_KEY: read('ANTHROPIC_API_KEY'),
          ANTHROPIC_MODEL: read('ANTHROPIC_MODEL'),
        });
        const logger = new Logger('Ai');
        if (providers.length > 0) logger.log(`AI providers, in order: ${providers.map((p) => p.id).join(', ')}`);
        else logger.warn('No AI key is set (GROQ_API_KEY, OPENAI_API_KEY or ANTHROPIC_API_KEY): asking the AI is unavailable');
        return providers;
      },
    },
    AiService,
  ],
})
export class AiModule {}
