import { Module, type ExecutionContext } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { createObserveModule } from '@nestjs/observe';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthModule } from './auth/auth.module.js';
import { envSchema, type Env } from './config/env.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthModule } from './health/health.module.js';
import { UsersModule } from './users/users.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

const requestPath = (context: ExecutionContext) => context.switchToHttp().getRequest<Request>().path;

@Module({
  imports: [
    // Telemetry stays off until the project is linked: `npx @nestjs/observe link` writes the keys to .env.
    ObserveModule.forRoot({
      enabled: Boolean(process.env.OBSERVE_APP_KEY && process.env.OBSERVE_APP_SECRET),
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
      serviceId: 'backend',
      http: { ignore: ['/health', '/ready'] },
    }),
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    DatabaseModule,
    // Every route needs a signed-in user unless it is marked @Public().
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: { key: config.get('JWT_SECRET', { infer: true }), ttl: config.get('ACCESS_TOKEN_TTL', { infer: true }) },
        refreshToken: {
          ttl: config.get('REFRESH_TOKEN_TTL', { infer: true }),
          absoluteTtl: config.get('REFRESH_TOKEN_ABSOLUTE_TTL', { infer: true }),
        },
      }),
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        // Everything: 120 requests a minute per IP.
        { name: 'default', ttl: 60_000, limit: 120 },
        // Sign-up, sign-in and token routes: tighter, set per route with @Throttle().
        { name: 'auth', ttl: 60_000, limit: 30, skipIf: (c) => !requestPath(c).startsWith('/auth/') },
        // Sign-in attempts per IP *and* email, so a single account can't be guessed at from one place.
        {
          name: 'login',
          ttl: 15 * 60_000,
          limit: 10,
          skipIf: (c) => requestPath(c) !== '/auth/login',
          getTracker: (req) => {
            const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
            return `${req.ip}|${email}`;
          },
        },
      ],
    }),
    UsersModule,
    AuthModule,
    HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
