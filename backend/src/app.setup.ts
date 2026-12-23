import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { Env } from './config/env.js';
import { AppLogger } from './logging/app-logger.js';
import { createRequestLogger } from './logging/request-logger.middleware.js';

/** Everything that is set up on the running app, shared by the real server and the tests. */
export function configureApp(app: NestExpressApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const logger = app.get(AppLogger);

  app.useLogger(logger); // startup, errors and our own messages all use one format
  app.set('trust proxy', config.get('TRUST_PROXY', { infer: true })); // so the logged IP is the visitor's
  app.use(createRequestLogger(logger)); // first, so every request is logged, even ones other middleware answers
  app.use(helmet());
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }) });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
  return { config, logger };
}
