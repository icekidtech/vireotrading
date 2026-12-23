import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ObserveInstrument } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  // Startup messages are held until the real logger exists, so they are not lost or formatted differently.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
    bufferLogs: true,
  });
  const { config, logger } = configureApp(app);

  const port = config.get('PORT', { infer: true });
  await app.listen(port);

  logger.log(`Listening on port ${port}`, 'Bootstrap', {
    environment: config.get('NODE_ENV', { infer: true }),
    logLevel: config.get('LOG_LEVEL', { infer: true }),
    logFile: config.get('LOG_FILE', { infer: true }) ?? 'none',
    emailSending: config.get('RESEND_API_KEY', { infer: true }) ? 'on' : 'off',
  });
}
await bootstrap();
