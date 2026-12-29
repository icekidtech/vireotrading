import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module.js';
import { CacheModule } from '../cache/cache.module.js';
import { EmailModule } from '../email/email.module.js';
import { SupportNotifier } from './support-notifier.js';
import { SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

@Module({ imports: [CacheModule, EmailModule, ActivityModule], controllers: [SupportController], providers: [SupportService, SupportNotifier] })
export class SupportModule {}
