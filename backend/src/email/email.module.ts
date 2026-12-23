import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import type { Env } from '../config/env.js';
import { EmailRateLimiter } from './email-rate-limiter.js';
import { EmailService, RESEND_CLIENT } from './email.service.js';

@Module({
  providers: [
    {
      provide: RESEND_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const apiKey = config.get('RESEND_API_KEY', { infer: true });
        return apiKey ? new Resend(apiKey) : null;
      },
    },
    EmailService,
    EmailRateLimiter,
  ],
  exports: [EmailService, EmailRateLimiter],
})
export class EmailModule {}
