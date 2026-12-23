import { Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { AppLogger } from './app-logger.js';
import { LogReasonFilter } from './log-reason.filter.js';
import { SecurityEventsListener } from './security-events.listener.js';

@Global()
@Module({
  providers: [
    {
      provide: AppLogger,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const format = config.get('LOG_FORMAT', { infer: true }) ?? (config.get('NODE_ENV', { infer: true }) === 'production' ? 'json' : 'pretty');
        const colors = config.get('LOG_COLORS', { infer: true }) ?? (Boolean(process.stdout.isTTY) && !process.env.NO_COLOR);
        return new AppLogger({
          level: config.get('LOG_LEVEL', { infer: true }),
          format,
          colors,
          filePath: config.get('LOG_FILE', { infer: true }),
        });
      },
    },
    { provide: APP_FILTER, useClass: LogReasonFilter },
    SecurityEventsListener,
  ],
  exports: [AppLogger],
})
export class LoggingModule implements OnApplicationShutdown {
  constructor(private readonly logger: AppLogger) {}

  async onApplicationShutdown() {
    await this.logger.close();
  }
}
