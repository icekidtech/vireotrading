import { Module } from '@nestjs/common';
import { AccountDeletionService } from './account-deletion.service.js';
import { UsersRepository } from './users.repository.js';

@Module({
  providers: [UsersRepository, AccountDeletionService],
  exports: [UsersRepository, AccountDeletionService],
})
export class UsersModule {}
