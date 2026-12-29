import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EmailVerificationService,
  PasswordHasher,
  PasswordResetService,
  TokenService,
  type TokenPair,
} from '@nestjs/authentication';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Env } from '../config/env.js';
import { describeWait, EmailRateLimiter } from '../email/email-rate-limiter.js';
import { EmailService } from '../email/email.service.js';
import { LEGAL_VERSIONS } from '../legal/versions.js';
import { AppLogger } from '../logging/app-logger.js';
import { hashEmail } from '../logging/identity.js';
import { checkName } from '../users/names.js';
import { UsersRepository, type User } from '../users/users.repository.js';
import { finishAfterResponse } from '../runtime.js';
import { ActivityService } from '../activity/activity.service.js';
/** Most tries at the password in 15 minutes for one account: changing it, or deleting the account. */
export const MAX_PASSWORD_CHECKS_PER_15_MINUTES = 10;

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
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    private readonly activity: ActivityService,
  ) {}

  /** Throws a 400 saying what is wrong with a name, in words fit to show beside the field. */
  validName(raw: string): string {
    const checked = checkName(raw);
    if (!checked.ok) throw new BadRequestException({ message: checked.message, field: 'name' });
    return checked.name;
  }

  async register(email: string, password: string, name?: string): Promise<AuthResult> {
    const checkedName = name === undefined ? null : this.validName(name);
    // Insert and let the unique index decide (409): a lookup first would race.
    // The sign-up route only lets through requests that accept these versions.
    const user = await this.users.create(email, await this.passwordHasher.hash(password), LEGAL_VERSIONS, checkedName);
    this.logger.security('log', 'account_created', { userId: user.id });
    finishAfterResponse(this.activity.record('signed_up', user.id));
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

    // Said only to someone who knows the password, so it tells a stranger nothing about the account.
    if (found.user.suspended) {
      this.logger.security('warn', 'login_refused_suspended', { userId: found.user.id });
      throw new ForbiddenException('This account is suspended. Contact support.');
    }
    if (found.user.closing) {
      this.logger.security('warn', 'login_refused_closing', { userId: found.user.id });
      throw new ForbiddenException('This account has been closed. Contact support if this is a mistake.');
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(found.user.id, await this.passwordHasher.hash(password));
    }
    finishAfterResponse(this.activity.record('signed_in', found.user.id));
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
    finishAfterResponse(this.passwordReset.onModuleDestroy());
  }

  /** Spends a reset link and sets the new password. Every session of the user ends. */
  async resetPassword(token: string, password: string): Promise<void> {
    const result = await this.passwordReset.reset(token, password);
    if (!result) throw new BadRequestException('This link is invalid or has expired. Request a new one.');

    finishAfterResponse(this.activity.record('reset_password', result.userId));
    const user = await this.users.findById(result.userId);
    if (user) {
      this.email.sendInBackground('password-changed', user.email, {
        email: user.email,
        url: `${this.config.get('APP_URL', { infer: true })}/forgot-password`,
      });
    }
  }

  /** Counts a try at the password for an account; too many in a short time are refused. */
  private async limitPasswordChecks(userId: string): Promise<void> {
    const window = Math.floor(Date.now() / (15 * 60_000));
    const used = await this.cache.increment(`auth:password-checks:${userId}:${window}`, 15 * 60);
    if (used > MAX_PASSWORD_CHECKS_PER_15_MINUTES) {
      this.logger.security('warn', 'password_check_limit_reached', { userId });
      throw new HttpException('Too many attempts. Wait a few minutes and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  /** Checks the password the person types against the one on their account. Wrong is a 400, not a 401, which would read as "signed out". */
  private async requirePassword(user: User, password: string, event: string): Promise<void> {
    const found = await this.users.findCredentials(user.email);
    const valid = await this.passwordHasher.verify(password, found?.passwordHash);
    if (!valid || !found) {
      this.logger.security('warn', event, { userId: user.id });
      throw new BadRequestException('Your current password is not right.');
    }
  }

  /**
   * Sets a new password for a signed-in person who knows the current one. Every device is signed out, this one gets a
   * fresh session straight away, and an email says it happened (so it is noticed if it was not them).
   */
  async changePassword(user: User, currentPassword: string, newPassword: string): Promise<TokenPair> {
    await this.limitPasswordChecks(user.id);
    await this.requirePassword(user, currentPassword, 'password_change_failed');
    if (newPassword === currentPassword) throw new BadRequestException('Choose a password that is different from the current one.');

    await this.users.updatePasswordHash(user.id, await this.passwordHasher.hash(newPassword));
    await this.tokens.revokeAll(user.id);
    this.logger.security('log', 'password_changed', { userId: user.id });
    finishAfterResponse(this.activity.record('changed_password', user.id));
    this.email.sendInBackground('password-changed', user.email, { email: user.email, url: `${this.config.get('APP_URL', { infer: true })}/forgot-password` });
    return this.issue(user);
  }

  /** Deletes the account and everything in it, for a signed-in person who confirms with their password. */
  async deleteAccount(user: User, password: string): Promise<void> {
    await this.limitPasswordChecks(user.id);
    await this.requirePassword(user, password, 'account_delete_failed');
    await this.tokens.revokeAll(user.id);
    // Noted before the account goes; the note keeps "an account was deleted" without the person.
    await this.activity.record('deleted_account', user.id);
    await this.users.delete(user.id);
    this.logger.security('log', 'account_deleted', { userId: user.id });
  }

  /** Spends a verification link, and welcomes the user. */
  async verifyEmail(token: string): Promise<void> {
    const verified = await this.emailVerification.verify(token);
    if (!verified) throw new BadRequestException('This link is invalid or has expired. Request a new one.');
    finishAfterResponse(this.activity.record('confirmed_email', verified.userId));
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
    finishAfterResponse(
      this.emailVerification.send({ id: user.id, email: user.email }).catch(() => {
        // The mail service already logged why.
      }),
    );
  }

  private async issue(user: User): Promise<TokenPair> {
    return (await this.tokens.issue(user.id, { method: 'password' })) as TokenPair;
  }
}
