import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module.js';
import { EmailModule } from '../email/email.module.js';
import { AdminInboxService } from './admin-inbox.service.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminController } from './admin.controller.js';
import { AuditService } from './audit.service.js';

@Module({ imports: [CacheModule, EmailModule], controllers: [AdminController], providers: [AdminStatsService, AdminUsersService, AdminInboxService, AuditService] })
export class AdminModule {}
