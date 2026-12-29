import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module.js';
import { CacheModule } from '../cache/cache.module.js';
import { EmailModule } from '../email/email.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccountEmailVerification, AccountPasswordReset } from './account-email.handlers.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { DrizzleEmailTokenStore } from './email-token.store.js';
import { DrizzleRefreshTokenStore } from './refresh-token.store.js';
import { DrizzleSessionStore } from './session.store.js';

@Module({
  imports: [UsersModule, EmailModule, CacheModule, ActivityModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuth,
    DrizzleRefreshTokenStore,
    DrizzleEmailTokenStore,
    DrizzleSessionStore,
    AccountPasswordReset,
    AccountEmailVerification,
  ],
})
export class AuthModule {}
