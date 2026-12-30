import { Body, Controller, Get, HttpCode, Ip, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { User } from '../users/users.repository.js';
import { contactSchema, createTicketSchema, feedbackSchema, messageSchema, surveySchema, type ContactBody, type CreateTicketBody, type FeedbackBody, type SurveyBody, type MessageBody } from './support.schemas.js';

const idSchema = z.uuid();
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

  @Get('feedback')
  async myFeedback(@CurrentUser() user: User) {
    return { feedback: await this.support.myFeedback(user.id) };
  }

  @Post('feedback')
  @HttpCode(204)
  async feedback(@CurrentUser() user: User, @Body({ schema: feedbackSchema }) body: FeedbackBody) {
    await this.support.addFeedback(user, body);
  }

  /** The person's tickets: open ones first, then their past (solved) ones. */
  @Get('tickets')
  async tickets(@CurrentUser() user: User) {
    return { tickets: await this.support.tickets(user.id) };
  }

  @Post('tickets')
  openTicket(@CurrentUser() user: User, @Body({ schema: createTicketSchema }) body: CreateTicketBody) {
    return this.support.openTicket(user, body);
  }

  @Get('tickets/:id')
  ticket(@CurrentUser() user: User, @Param('id', { schema: idSchema }) id: string) {
    return this.support.ticket(user.id, id);
  }

  @Post('tickets/:id/messages')
  send(@CurrentUser() user: User, @Param('id', { schema: idSchema }) id: string, @Body({ schema: messageSchema }) body: MessageBody) {
    return this.support.sendMessage(user, id, body.body);
  }

  /** "It is solved": the ticket moves to the person's past tickets. */
  @Post('tickets/:id/close')
  @HttpCode(204)
  close(@CurrentUser() user: User, @Param('id', { schema: idSchema }) id: string) {
    return this.support.closeTicket(user.id, id);
  }

  /** Told by the ticket page while the person types, at most every few seconds. */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('tickets/:id/typing')
  @HttpCode(204)
  typing(@CurrentUser() user: User, @Param('id', { schema: idSchema }) id: string) {
    return this.support.typing(user.id, id);
  }
}
