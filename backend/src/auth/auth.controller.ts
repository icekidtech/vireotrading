import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { User } from '../users/users.repository.js';
import { AuthService } from './auth.service.js';
import {
  changePasswordSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type ChangePasswordBody,
  type DeleteAccountBody,
  type ForgotPasswordBody,
  type LoginBody,
  type RefreshBody,
  type RegisterBody,
  type ResetPasswordBody,
  type VerifyEmailBody,
} from './auth.schemas.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_MINUTE = 60 * 1000;

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ auth: { limit: 5, ttl: ONE_MINUTE } })
  @Post('register')
  register(@Body({ schema: registerSchema }) body: RegisterBody) {
    return this.auth.register(body.email, body.password, body.name);
  }

  /** Limited per IP, and separately per IP and email, so one account can't be guessed at. */
  @Public()
  @Throttle({ auth: { limit: 10, ttl: ONE_MINUTE }, login: { limit: 10, ttl: FIFTEEN_MINUTES } })
  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginSchema }) body: LoginBody) {
    return this.auth.login(body.email, body.password);
  }

  @Public()
  @Throttle({ auth: { limit: 30, ttl: ONE_MINUTE } })
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body({ schema: refreshSchema }) body: RefreshBody) {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Throttle({ auth: { limit: 30, ttl: ONE_MINUTE } })
  @Post('logout')
  @HttpCode(204)
  async logout(@Body({ schema: refreshSchema }) body: RefreshBody) {
    await this.auth.logout(body.refreshToken);
  }

  /** Always answers 202 with the same words, whether or not the address has an account. */
  @Public()
  @Throttle({ auth: { limit: 5, ttl: ONE_MINUTE }, mail: { limit: 3, ttl: FIFTEEN_MINUTES } })
  @Post('forgot-password')
  @HttpCode(202)
  forgotPassword(@Body({ schema: forgotPasswordSchema }) body: ForgotPasswordBody) {
    this.auth.requestPasswordReset(body.email);
    return { message: 'If an account exists for that email, a reset link is on its way.' };
  }

  @Public()
  @Throttle({ auth: { limit: 10, ttl: ONE_MINUTE } })
  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(@Body({ schema: resetPasswordSchema }) body: ResetPasswordBody) {
    await this.auth.resetPassword(body.token, body.password);
  }

  /** A POST, not a link that does the work on GET, so mail scanners that open links can't spend it. */
  @Public()
  @Throttle({ auth: { limit: 10, ttl: ONE_MINUTE } })
  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body({ schema: verifyEmailSchema }) body: VerifyEmailBody) {
    await this.auth.verifyEmail(body.token);
    return { verified: true };
  }

  @Throttle({ auth: { limit: 5, ttl: ONE_MINUTE }, mail: { limit: 3, ttl: FIFTEEN_MINUTES } })
  @Post('resend-verification')
  @HttpCode(202)
  async resendVerification(@CurrentUser() user: User) {
    await this.auth.resendVerification(user);
    return { message: 'We sent you a new confirmation link.' };
  }

  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentUser() user: User) {
    await this.auth.logoutEverywhere(user.id);
  }

  @Throttle({ auth: { limit: 5, ttl: ONE_MINUTE } })
  @Post('change-password')
  @HttpCode(200)
  changePassword(@CurrentUser() user: User, @Body({ schema: changePasswordSchema }) body: ChangePasswordBody) {
    return this.auth.changePassword(user, body.currentPassword, body.newPassword);
  }

  @Throttle({ auth: { limit: 5, ttl: ONE_MINUTE } })
  @Post('delete-account')
  @HttpCode(204)
  async deleteAccount(@CurrentUser() user: User, @Body({ schema: deleteAccountSchema }) body: DeleteAccountBody) {
    await this.auth.deleteAccount(user, body.password);
  }

  @Get('me')
  me(@CurrentUser() user: User) {
    return user;
  }
}
