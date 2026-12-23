import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuthenticationEvents, type AuthenticationEvent } from '@nestjs/authentication';
import type { Subscription } from 'rxjs';
import { AppLogger } from './app-logger.js';
import { hashEmail } from './identity.js';

/** Turns the auth package's events into log lines. Addresses are fingerprinted, never written out. */
@Injectable()
export class SecurityEventsListener implements OnModuleInit, OnModuleDestroy {
  private subscription?: Subscription;

  constructor(
    private readonly events: AuthenticationEvents,
    private readonly logger: AppLogger,
  ) {}

  onModuleInit() {
    this.subscription = this.events.events$.subscribe((event) => this.record(event));
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }

  private record(event: AuthenticationEvent) {
    switch (event.type) {
      case 'sign-in':
        return this.logger.security('log', 'sign_in', { userId: event.userId, method: event.method });
      case 'sign-out':
        return this.logger.security('log', event.everywhere ? 'sign_out_everywhere' : 'sign_out', { userId: event.userId });
      case 'refresh-token-reused':
        // A spent refresh token came back: someone may have copied it. The sign-in is ended.
        return this.logger.security('error', 'refresh_token_reused', { userId: event.userId, tokenFamilyId: event.tokenFamilyId });
      case 'password-reset-requested':
        return this.logger.security('log', 'password_reset_requested', {
          emailHash: hashEmail(event.email),
          accountFound: event.userId !== undefined,
        });
      case 'password-reset':
        return this.logger.security('log', 'password_reset_completed', { userId: event.userId });
      case 'password-reset-refused':
        return this.logger.security('warn', 'password_reset_refused', {
          reason: event.reason,
          ...(event.email && { emailHash: hashEmail(event.email) }),
        });
      case 'email-verified':
        return this.logger.security('log', 'email_verified', { userId: event.userId });
      default:
        return this.logger.debug(`auth event: ${event.type}`, 'Security');
    }
  }
}
