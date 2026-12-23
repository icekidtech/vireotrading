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
        // Colours are built in: development and test are always coloured and readable. Production writes plain
        // JSON lines, which log tools can read (colour codes would only get in their way).
        const production = config.get('NODE_ENV', { infer: true }) === 'production';
        const format = production ? 'json' : 'pretty';
        const colors = !production && !process.env.NO_COLOR; // NO_COLOR is the standard way for a person to turn colours off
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
