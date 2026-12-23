import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  EmailVerificationHandler,
  PasswordResetHandler,
  type EmailVerificationLink,
  type PasswordResetAccount,
  type PasswordResetLink,
} from '@nestjs/authentication';
import { describeDuration } from '../email/templates.js';
import { EmailService } from '../email/email.service.js';
import { UsersRepository } from '../users/users.repository.js';

/** Tells the auth package how to find accounts, update passwords and send the reset email. */
@Injectable()
export class AccountPasswordReset extends PasswordResetHandler {
  constructor(
    private readonly users: UsersRepository,
    private readonly email: EmailService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('passwordReset', this);
  }

  async findUser(email: string): Promise<PasswordResetAccount | null> {
    return this.users.findResetAccount(email.trim().toLowerCase());
  }

  /** The package calls this in the background and reveals nothing about whether the account exists. */
  async send(link: PasswordResetLink): Promise<void> {
    await this.email.send('password-reset', link.email, {
      email: link.email,
      url: link.url,
      expiresIn: describeDuration(link.expiresAt.getTime() - Date.now()),
    });
  }

  updatePassword(userId: string, passwordHash: string): Promise<void> {
    return this.users.updatePasswordHash(userId, passwordHash);
  }
}

/** Tells the auth package how to send the verification email and record that an address is verified. */
@Injectable()
export class AccountEmailVerification extends EmailVerificationHandler {
  constructor(
    private readonly users: UsersRepository,
    private readonly email: EmailService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('emailVerification', this);
  }

  async send(link: EmailVerificationLink): Promise<void> {
    await this.email.send('verify-email', link.email, {
      email: link.email,
      url: link.url,
      expiresIn: describeDuration(link.expiresAt.getTime() - Date.now()),
    });
  }

  markVerified(userId: string, email: string): Promise<boolean> {
    return this.users.markEmailVerified(userId, email);
  }

  isVerified(user: unknown): boolean {
    return (user as { emailVerified?: boolean }).emailVerified === true;
  }
}
