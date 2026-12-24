import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module.js';
import { DrawingsController } from './drawings.controller.js';
import { DrawingsService } from './drawings.service.js';

@Module({ imports: [CacheModule], controllers: [DrawingsController], providers: [DrawingsService] })
export class DrawingsModule {}
