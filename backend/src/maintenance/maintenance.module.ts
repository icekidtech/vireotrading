import { Module } from '@nestjs/common';
import { NewsModule } from '../news/news.module.js';
import { UsersModule } from '../users/users.module.js';
import { MaintenanceController } from './maintenance.controller.js';

@Module({ imports: [NewsModule, UsersModule], controllers: [MaintenanceController] })
export class MaintenanceModule {}
