import { Body, Controller, Get, HttpCode, Ip, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { User } from '../users/users.repository.js';
import { contactSchema, feedbackSchema, messageSchema, surveySchema, type ContactBody, type FeedbackBody, type SurveyBody, type MessageBody } from './support.schemas.js';
import { SupportService } from './support.service.js';

/** Signed-in users only, apart from the contact form and the survey. There the sender is the login, never a field of the request. Each person sees only their own conversation. */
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

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('survey')
  @HttpCode(204)
  async survey(@Ip() ip: string, @Body({ schema: surveySchema }) body: SurveyBody) {
    await this.support.addSurvey(ip, body);
  }

  @Post('feedback')
  @HttpCode(204)
  async feedback(@CurrentUser() user: User, @Body({ schema: feedbackSchema }) body: FeedbackBody) {
    await this.support.addFeedback(user, body);
  }

  @Get('messages')
  async messages(@CurrentUser() user: User) {
    return { messages: await this.support.messages(user.id) };
  }

  /** Told by the chat page while the person types, at most every few seconds. */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('typing')
  @HttpCode(204)
  typing(@CurrentUser() user: User) {
    return this.support.typing(user.id);
  }

  @Post('messages')
  send(@CurrentUser() user: User, @Body({ schema: messageSchema }) body: MessageBody) {
    return this.support.send(user, body.body);
  }
}
