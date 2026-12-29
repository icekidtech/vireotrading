import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module.js';
import { ActivityService } from './activity.service.js';

@Module({ imports: [CacheModule], providers: [ActivityService], exports: [ActivityService] })
export class ActivityModule {}
