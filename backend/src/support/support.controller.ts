import { Body, Controller, Get, HttpCode, Ip, Param, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { User } from '../users/users.repository.js';
import { contactSchema, feedbackSchema, messageSchema, userIdSchema, type ContactBody, type FeedbackBody, type MessageBody } from './support.schemas.js';
import { SupportService } from './support.service.js';

/** Signed-in users only, apart from the contact form. There the sender is the login, never a field of the request. */
@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  /** Open to anyone: the contact page is for people without an account too. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('contact')
  @HttpCode(204)
  async contact(@Ip() ip: string, @Body({ schema: contactSchema }) body: ContactBody) {
    await this.support.contact(ip, body);
  }

  @Get('me')
  me(@CurrentUser() user: User) {
    return { team: this.support.isTeam(user) };
  }

  @Post('feedback')
  @HttpCode(204)
  async feedback(@CurrentUser() user: User, @Body({ schema: feedbackSchema }) body: FeedbackBody) {
    await this.support.addFeedback(user.id, body);
  }

  @Get('messages')
  async messages(@CurrentUser() user: User) {
    return { messages: await this.support.messages(user.id) };
  }

  @Post('messages')
  send(@CurrentUser() user: User, @Body({ schema: messageSchema }) body: MessageBody) {
    return this.support.send(user.id, body.body);
  }

  @Get('inbox')
  inbox(@CurrentUser() user: User) {
    return this.support.inbox(user);
  }

  @Get('inbox/:userId')
  async thread(@CurrentUser() user: User, @Param('userId', { schema: userIdSchema }) userId: string) {
    return { messages: await this.support.thread(user, userId) };
  }

  @Post('inbox/:userId')
  reply(@CurrentUser() user: User, @Param('userId', { schema: userIdSchema }) userId: string, @Body({ schema: messageSchema }) body: MessageBody) {
    return this.support.reply(user, userId, body.body);
  }
}
