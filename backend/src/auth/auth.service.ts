import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EmailVerificationService,
  PasswordHasher,
  PasswordResetService,
  TokenService,
  type TokenPair,
} from '@nestjs/authentication';
import type { Env } from '../config/env.js';
import { describeWait, EmailRateLimiter } from '../email/email-rate-limiter.js';
import { EmailService } from '../email/email.service.js';
import { LEGAL_VERSIONS } from '../legal/versions.js';
import { AppLogger } from '../logging/app-logger.js';
import { hashEmail } from '../logging/identity.js';
import { UsersRepository, type User } from '../users/users.repository.js';

export interface AuthResult extends TokenPair {
  user: User;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly passwordReset: PasswordResetService,
    private readonly emailVerification: EmailVerificationService,
    private readonly email: EmailService,
    private readonly rateLimiter: EmailRateLimiter,
    private readonly config: ConfigService<Env, true>,
    private readonly logger: AppLogger,
  ) {}

  async register(email: string, password: string): Promise<AuthResult> {
    // Insert and let the unique index decide (409): a lookup first would race.
    // The sign-up route only lets through requests that accept these versions.
    const user = await this.users.create(email, await this.passwordHasher.hash(password), LEGAL_VERSIONS);
    this.logger.security('log', 'account_created', { userId: user.id });
    this.sendVerificationInBackground(user);
    return { user, ...(await this.issue(user)) };
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const found = await this.users.findCredentials(email);
    // With no account, verify() checks a dummy hash: an unknown email costs the same time
    // as a wrong password, so timing doesn't reveal which emails are registered.
    const valid = await this.passwordHasher.verify(password, found?.passwordHash);
    if (!valid || !found) {
      // The client gets one message for both cases; the log says which, so attacks are visible to us.
      this.logger.security('warn', 'login_failed', {
        emailHash: hashEmail(email),
        reason: found ? 'wrong_password' : 'unknown_account',
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(found.user.id, await this.passwordHasher.hash(password));
    }
    return { user: found.user, ...(await this.issue(found.user)) };
  }

  /** Spends a refresh token and returns its successor. A reused token revokes its whole family. */
  refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.refresh(refreshToken);
  }

  /** Signs out one device. Answers the same for unknown tokens, so nothing is revealed. */
  async logout(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  /** Signs out every device. Access tokens already issued live until they expire (keep the TTL short). */
  logoutEverywhere(userId: string): Promise<void> {
    return this.tokens.revokeAll(userId);
  }

  /**
   * Asks for a reset link by email. Always answers the same, whether or not the address has an
   * account, and the email goes out in the background, so the response time doesn't tell either.
   * The one honest exception: when email is not set up, nothing can be sent, so say so.
   */
  requestPasswordReset(email: string): void {
    this.requireEmail();
    this.passwordReset.request(email);
  }

  /** Spends a reset link and sets the new password. Every session of the user ends. */
  async resetPassword(token: string, password: string): Promise<void> {
    const result = await this.passwordReset.reset(token, password);
    if (!result) throw new BadRequestException('This link is invalid or has expired. Request a new one.');

    const user = await this.users.findById(result.userId);
    if (user) {
      this.email.sendInBackground('password-changed', user.email, {
        email: user.email,
        url: `${this.config.get('APP_URL', { infer: true })}/forgot-password`,
      });
    }
  }

  /** Spends a verification link, and welcomes the user. */
  async verifyEmail(token: string): Promise<void> {
    const verified = await this.emailVerification.verify(token);
    if (!verified) throw new BadRequestException('This link is invalid or has expired. Request a new one.');
    this.email.sendInBackground('welcome', verified.email, { url: `${this.config.get('APP_URL', { infer: true })}/dashboard` });
  }

  async resendVerification(user: User): Promise<void> {
    this.requireEmail();
    if (user.emailVerified) throw new ConflictException('Your email is already confirmed.');

    // A per-user limit per hour and per day, so the button can't be used to flood an inbox.
    const limit = await this.rateLimiter.consume(user.id, 'verify-email');
    if (!limit.allowed) {
      this.logger.security('warn', 'verification_email_limit_reached', { userId: user.id, retryAfterSeconds: limit.retryAfterSeconds });
      throw new HttpException(
        { message: `You've asked for too many confirmation emails. Try again in ${describeWait(limit.retryAfterSeconds)}.`, retryAfterSeconds: limit.retryAfterSeconds },
        HttpStatus.TOO_MANY_REQUESTS,
        { description: 'Too Many Requests' },
      );
    }
    await this.emailVerification.send({ id: user.id, email: user.email });
  }

  private requireEmail() {
    if (!this.email.isConfigured()) {
      throw new ServiceUnavailableException('Email is not available right now. Please try again later.');
    }
  }

  /** A sign-up that succeeded stays successful if the email can't go out; the user can ask for another. */
  private sendVerificationInBackground(user: User) {
    if (!this.email.isConfigured()) return;
    this.emailVerification.send({ id: user.id, email: user.email }).catch(() => {
      // The mail service already logged why.
    });
  }

  private async issue(user: User): Promise<TokenPair> {
    return (await this.tokens.issue(user.id, { method: 'password' })) as TokenPair;
  }
}
