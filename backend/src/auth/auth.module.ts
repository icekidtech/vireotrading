import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccountEmailVerification, AccountPasswordReset } from './account-email.handlers.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { DrizzleEmailTokenStore } from './email-token.store.js';
import { DrizzleRefreshTokenStore } from './refresh-token.store.js';

@Module({
  imports: [UsersModule, EmailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuth,
    DrizzleRefreshTokenStore,
    DrizzleEmailTokenStore,
    AccountPasswordReset,
    AccountEmailVerification,
  ],
})
export class AuthModule {}
