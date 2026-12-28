import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module.js';
import { SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

@Module({ imports: [CacheModule], controllers: [SupportController], providers: [SupportService] })
export class SupportModule {}
