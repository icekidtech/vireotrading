import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module.js';
import { IndicatorsController } from './indicators.controller.js';
import { IndicatorsService } from './indicators.service.js';

@Module({ imports: [CacheModule], controllers: [IndicatorsController], providers: [IndicatorsService] })
export class IndicatorsModule {}
