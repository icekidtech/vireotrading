import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheModule } from '../cache/cache.module.js';
import type { Env } from '../config/env.js';
import { MarketDataModule } from '../market-data/market-data.module.js';
import { AiController } from './ai.controller.js';
import { createProviders, requireProviders, type AiProvider } from './ai.providers.js';
import { AI_PROVIDERS, AiService } from './ai.service.js';

/**
 * The providers the server was given keys for, in the order set. With none, this throws and the server does not start: a
 * missing key is for whoever runs the server to fix at once, not something a trader should come across.
 */
export function providersFromConfig(config: ConfigService<Env, true>): AiProvider[] {
  const read = <K extends keyof Env>(key: K) => config.get(key, { infer: true }) as Env[K];
  const providers = requireProviders(
    createProviders({
      AI_PROVIDERS: read('AI_PROVIDERS'),
      GROQ_API_KEY: read('GROQ_API_KEY'),
      GROQ_MODEL: read('GROQ_MODEL'),
      OPENAI_API_KEY: read('OPENAI_API_KEY'),
      OPENAI_MODEL: read('OPENAI_MODEL'),
      ANTHROPIC_API_KEY: read('ANTHROPIC_API_KEY'),
      ANTHROPIC_MODEL: read('ANTHROPIC_MODEL'),
    }),
  );
  new Logger('Ai').log(`AI providers, in order: ${providers.map((p) => p.id).join(', ')}`);
  return providers;
}

@Module({
  imports: [CacheModule, MarketDataModule],
  controllers: [AiController],
  providers: [
    {
      provide: AI_PROVIDERS,
      inject: [ConfigService],
      useFactory: providersFromConfig,
    },
    AiService,
  ],
})
export class AiModule {}
