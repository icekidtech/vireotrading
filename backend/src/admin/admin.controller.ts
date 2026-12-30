import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { AdminInboxService } from './admin-inbox.service.js';
import { AdminLiveService } from './admin-live.service.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AdminTeamService } from './admin-team.service.js';
import { AdminUsersService } from './admin-users.service.js';
import { AnyAdmin, CurrentAdmin, RequirePermission, SuperOnly } from './admin-access.js';
import { describeAdmin } from './admin-auth.service.js';
import type { AdminContext } from './admin-context.js';
import { AdminGuard } from './admin.guard.js';
import {
  createAdminSchema,
  feedbackReplySchema,
  handledSchema,
  idSchema,
  inboxQuerySchema,
  liveQuerySchema,
  noteSchema,
  resolveSchema,
  activityQuerySchema,
  type ActivityQuery,
  replySchema,
  roleBodySchema,
  updateAdminSchema,
  usersQuerySchema,
  type CreateAdminBody,
  type FeedbackReplyBody,
  type HandledBody,
  type InboxQuery,
  type LiveQuery,
  type NoteBody,
  type ResolveBody,
  type ReplyBody,
  type RoleBody,
  type UpdateAdminBody,
  type UsersQuery,
} from './admin.schemas.js';
import { AuditService } from './audit.service.js';

/**
 * Everything the admin dashboard does. Marked public because the product's sign-in does not apply here: the admin guard on the class
 * decides, and every route names the permission it needs (a route that names none is refused).
 */
@Public()
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly stats: AdminStatsService,
    private readonly users: AdminUsersService,
    private readonly inbox: AdminInboxService,
    private readonly audit: AuditService,
    private readonly team: AdminTeamService,
    private readonly live: AdminLiveService,
  ) {}

  /** Who is signed in, what they may do, and the numbers for the menu (only for what they may read): everything a page needs to start, in one call. */
  @AnyAdmin()
  @Get('me')
  async me(@CurrentAdmin() admin: AdminContext) {
    return { ...describeAdmin(admin), waiting: await this.stats.waiting((permission) => admin.permissions.includes(permission)) };
  }

  @RequirePermission('overview:read')
  @Get('overview')
  overview() {
    return this.stats.overview();
  }

  @RequirePermission('system:read')
  @Get('system')
  system() {
    return this.stats.system();
  }

  @RequirePermission('activity:read')
  @Get('live')
  liveFeed(@Query({ schema: liveQuerySchema }) query: LiveQuery) {
    return this.live.events(query.after);
  }

  @RequirePermission('audit:read')
  @Get('activity')
  activity(@Query({ schema: activityQuerySchema }) query: ActivityQuery) {
    return this.audit.list(query);
  }

  @RequirePermission('users:read')
  @Get('users')
  listUsers(@Query({ schema: usersQuerySchema }) query: UsersQuery) {
    return this.users.list(query);
  }

  @RequirePermission('users:read')
  @Get('users/:id')
  user(@Param('id', { schema: idSchema }) id: string) {
    return this.users.detail(id);
  }

  @RequirePermission('users:write')
  @Post('users/:id/suspend')
  @HttpCode(204)
  suspend(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.users.suspend(admin, id);
  }

  @RequirePermission('users:write')
  @Post('users/:id/unsuspend')
  @HttpCode(204)
  unsuspend(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.users.unsuspend(admin, id);
  }

  @RequirePermission('users:write')
  @Post('users/:id/sign-out')
  @HttpCode(204)
  signOut(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.users.signOut(admin, id);
  }

  @RequirePermission('users:write')
  @Post('users/:id/confirm-email')
  @HttpCode(204)
  confirmEmail(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.users.confirmEmail(admin, id);
  }

  @RequirePermission('users:write')
  @Post('users/:id/send-confirmation')
  @HttpCode(204)
  sendConfirmation(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.users.sendConfirmation(admin, id);
  }

  /** Starts the 30 days before the account is deleted for good. */
  @RequirePermission('users:delete')
  @Delete('users/:id')
  @HttpCode(204)
  deleteUser(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.users.scheduleDeletion(admin, id);
  }

  @RequirePermission('users:delete')
  @Post('users/:id/cancel-deletion')
  @HttpCode(204)
  cancelDeletion(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.users.cancelDeletion(admin, id);
  }

  @RequirePermission('support:read')
  @Get('tickets')
  tickets() {
    return this.inbox.tickets();
  }

  @RequirePermission('support:read')
  @Get('tickets/:id')
  ticket(@Param('id', { schema: idSchema }) id: string) {
    return this.inbox.ticket(id);
  }

  @RequirePermission('support:read')
  @Get('tickets/:id/pulse')
  pulse(@Param('id', { schema: idSchema }) id: string) {
    return this.inbox.pulse(id);
  }

  @RequirePermission('support:write')
  @Post('tickets/:id/messages')
  reply(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: replySchema }) body: ReplyBody) {
    return this.inbox.reply(admin, id, body.body);
  }

  @RequirePermission('support:write')
  @Post('tickets/:id/resolve')
  @HttpCode(204)
  resolveTicket(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: resolveSchema }) body: ResolveBody) {
    return this.inbox.setResolved(admin, id, body.resolved);
  }

  @RequirePermission('support:write')
  @Post('tickets/:id/notes')
  addNote(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: noteSchema }) body: NoteBody) {
    return this.inbox.addNote(admin, id, body.body);
  }

  @RequirePermission('feedback:read')
  @Get('feedback')
  feedback(@Query({ schema: inboxQuerySchema }) query: InboxQuery) {
    return this.inbox.feedback(query);
  }

  @RequirePermission('feedback:write')
  @Post('feedback/:id/reply')
  @HttpCode(204)
  replyToFeedback(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: feedbackReplySchema }) body: FeedbackReplyBody) {
    return this.inbox.replyToFeedback(admin, id, body.body);
  }

  @RequirePermission('feedback:write')
  @Patch('feedback/:id')
  @HttpCode(204)
  handleFeedback(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: handledSchema }) body: HandledBody) {
    return this.inbox.setFeedbackHandled(admin, id, body.handled);
  }

  @RequirePermission('contacts:read')
  @Get('contacts')
  contacts(@Query({ schema: inboxQuerySchema }) query: InboxQuery) {
    return this.inbox.contacts(query);
  }

  @RequirePermission('contacts:write')
  @Patch('contacts/:id')
  @HttpCode(204)
  handleContact(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: handledSchema }) body: HandledBody) {
    return this.inbox.setContactHandled(admin, id, body.handled);
  }

  @RequirePermission('survey:read')
  @Get('survey')
  survey() {
    return this.inbox.survey();
  }

  // The rest is for the super admin alone.

  @SuperOnly()
  @Get('team')
  listTeam() {
    return this.team.list();
  }

  @SuperOnly()
  @Post('team')
  createAdmin(@CurrentAdmin() admin: AdminContext, @Body({ schema: createAdminSchema }) body: CreateAdminBody) {
    return this.team.create(admin, body);
  }

  @SuperOnly()
  @Patch('team/:id')
  @HttpCode(204)
  updateAdmin(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: updateAdminSchema }) body: UpdateAdminBody) {
    return this.team.update(admin, id, body);
  }

  @SuperOnly()
  @Post('team/:id/suspend')
  @HttpCode(204)
  suspendAdmin(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.team.suspend(admin, id);
  }

  @SuperOnly()
  @Post('team/:id/unsuspend')
  @HttpCode(204)
  unsuspendAdmin(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.team.unsuspend(admin, id);
  }

  @SuperOnly()
  @Post('team/:id/invite')
  @HttpCode(204)
  resendInvite(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.team.resendInvite(admin, id);
  }

  @SuperOnly()
  @Delete('team/:id')
  @HttpCode(204)
  removeAdmin(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.team.remove(admin, id);
  }

  @SuperOnly()
  @Get('roles')
  roles() {
    return this.team.roles();
  }

  @SuperOnly()
  @Post('roles')
  createRole(@CurrentAdmin() admin: AdminContext, @Body({ schema: roleBodySchema }) body: RoleBody) {
    return this.team.createRole(admin, body);
  }

  @SuperOnly()
  @Patch('roles/:id')
  @HttpCode(204)
  updateRole(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: roleBodySchema }) body: RoleBody) {
    return this.team.updateRole(admin, id, body);
  }

  @SuperOnly()
  @Delete('roles/:id')
  @HttpCode(204)
  deleteRole(@CurrentAdmin() admin: AdminContext, @Param('id', { schema: idSchema }) id: string) {
    return this.team.deleteRole(admin, id);
  }
}
