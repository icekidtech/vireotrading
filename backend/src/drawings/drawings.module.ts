import { Module } from '@nestjs/common';
import { DrawingsController } from './drawings.controller.js';
import { DrawingsService } from './drawings.service.js';

@Module({ controllers: [DrawingsController], providers: [DrawingsService] })
export class DrawingsModule {}
