import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module.js';
import { CacheModule } from '../cache/cache.module.js';
import { EmailModule } from '../email/email.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminLiveService } from './admin-live.service.js';
import { AdminLinksService } from './admin-links.service.js';
import { AdminInboxService } from './admin-inbox.service.js';
import { AdminSessionsService } from './admin-sessions.service.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AdminTeamService } from './admin-team.service.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminController } from './admin.controller.js';
import { AdminGuard } from './admin.guard.js';
import { AuditService } from './audit.service.js';

@Module({
  imports: [CacheModule, EmailModule, ActivityModule, UsersModule],
  controllers: [AdminAuthController, AdminController],
  providers: [AdminLiveService, AdminLinksService, AdminGuard, AdminSessionsService, AdminAuthService, AdminTeamService, AdminStatsService, AdminUsersService, AdminInboxService, AuditService],
})
export class AdminModule {}
