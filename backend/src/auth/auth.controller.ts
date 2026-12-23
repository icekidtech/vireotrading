import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { User } from '../users/users.repository.js';
import { AuthService } from './auth.service.js';
import {
  loginSchema,
  refreshSchema,
  registerSchema,
  type LoginBody,
  type RefreshBody,
  type RegisterBody,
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
    return this.auth.register(body.email, body.password);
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

  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentUser() user: User) {
    await this.auth.logoutEverywhere(user.id);
  }

  @Get('me')
  me(@CurrentUser() user: User) {
    return user;
  }
}
