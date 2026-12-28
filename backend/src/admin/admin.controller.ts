import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/users.repository.js';
import { AdminInboxService } from './admin-inbox.service.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminGuard } from './admin.guard.js';
import { handledSchema, idSchema, inboxQuerySchema, pageSchema, replySchema, usersQuerySchema, type HandledBody, type InboxQuery, type ReplyBody, type UsersQuery } from './admin.schemas.js';
import { AuditService } from './audit.service.js';

/** Everything the admin dashboard does. Every route here is for admins only: the guard is on the class. */
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly stats: AdminStatsService,
    private readonly users: AdminUsersService,
    private readonly inbox: AdminInboxService,
    private readonly audit: AuditService,
  ) {}

  @Get('me')
  me(@CurrentUser() user: User) {
    return { id: user.id, email: user.email, name: user.name };
  }

  @Get('overview')
  overview() {
    return this.stats.overview();
  }

  @Get('system')
  system() {
    return this.stats.system();
  }

  @Get('activity')
  activity(@Query({ schema: pageSchema }) query: { page: number }) {
    return this.audit.list(query.page);
  }

  @Get('users')
  listUsers(@Query({ schema: usersQuerySchema }) query: UsersQuery) {
    return this.users.list(query);
  }

  @Get('users/:id')
  user(@Param('id', { schema: idSchema }) id: string) {
    return this.users.detail(id);
  }

  @Post('users/:id/suspend')
  @HttpCode(204)
  suspend(@CurrentUser() admin: User, @Param('id', { schema: idSchema }) id: string) {
    return this.users.suspend(admin, id);
  }

  @Post('users/:id/unsuspend')
  @HttpCode(204)
  unsuspend(@CurrentUser() admin: User, @Param('id', { schema: idSchema }) id: string) {
    return this.users.unsuspend(admin, id);
  }

  @Post('users/:id/sign-out')
  @HttpCode(204)
  signOut(@CurrentUser() admin: User, @Param('id', { schema: idSchema }) id: string) {
    return this.users.signOut(admin, id);
  }

  @Post('users/:id/confirm-email')
  @HttpCode(204)
  confirmEmail(@CurrentUser() admin: User, @Param('id', { schema: idSchema }) id: string) {
    return this.users.confirmEmail(admin, id);
  }

  /** The role can only be taken away here. Admins are created from the command line, never promoted. */
  @Post('users/:id/remove-admin')
  @HttpCode(204)
  removeAdmin(@CurrentUser() admin: User, @Param('id', { schema: idSchema }) id: string) {
    return this.users.removeAdmin(admin, id);
  }

  @Delete('users/:id')
  @HttpCode(204)
  deleteUser(@CurrentUser() admin: User, @Param('id', { schema: idSchema }) id: string) {
    return this.users.delete(admin, id);
  }

  @Get('conversations')
  conversations() {
    return this.inbox.conversations();
  }

  @Get('conversations/:userId')
  conversation(@Param('userId', { schema: idSchema }) userId: string) {
    return this.inbox.conversation(userId);
  }

  @Post('conversations/:userId')
  reply(@CurrentUser() admin: User, @Param('userId', { schema: idSchema }) userId: string, @Body({ schema: replySchema }) body: ReplyBody) {
    return this.inbox.reply(admin, userId, body.body);
  }

  @Get('feedback')
  feedback(@Query({ schema: inboxQuerySchema }) query: InboxQuery) {
    return this.inbox.feedback(query);
  }

  @Patch('feedback/:id')
  @HttpCode(204)
  handleFeedback(@CurrentUser() admin: User, @Param('id', { schema: idSchema }) id: string, @Body({ schema: handledSchema }) body: HandledBody) {
    return this.inbox.setFeedbackHandled(admin, id, body.handled);
  }

  @Get('contacts')
  contacts(@Query({ schema: inboxQuerySchema }) query: InboxQuery) {
    return this.inbox.contacts(query);
  }

  @Patch('contacts/:id')
  @HttpCode(204)
  handleContact(@CurrentUser() admin: User, @Param('id', { schema: idSchema }) id: string, @Body({ schema: handledSchema }) body: HandledBody) {
    return this.inbox.setContactHandled(admin, id, body.handled);
  }

  @Get('survey')
  survey() {
    return this.inbox.survey();
  }
}
