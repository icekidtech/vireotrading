import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ObserveInstrument } from './app.module.js';
import { configureApp } from './app.setup.js';

type Handler = (req: unknown, res: unknown) => void;

/** The backend as a plain request handler, for Vercel, which runs it as a function instead of a long-running server (main.ts). */
let ready: Promise<Handler> | null = null;

export function handler(): Promise<Handler> {
  // Built once per warm function instance. A failed start is not kept, so the next request tries again.
  ready ??= (async () => {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
      instrument: ObserveInstrument,
      bufferLogs: true,
      // A start-up failure is thrown to the caller, who logs it. Nest's default is to kill the process on the spot, which on a
      // function host shows up as a crash with no explanation.
      abortOnError: false,
    });
    configureApp(app);
    await app.init();
    return app.getHttpAdapter().getInstance() as Handler;
  })().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
}
