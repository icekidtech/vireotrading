import { ConflictException, HttpException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Database } from '../db/database.js';
import { contactMessages, feedback, supportMessages, supportTickets, surveyResponses } from '../db/schema.js';
import type { User } from '../users/users.repository.js';
import { ActivityService } from '../activity/activity.service.js';
import { finishAfterResponse } from '../runtime.js';
import { SupportNotifier } from './support-notifier.js';
import { TYPING_SECONDS, typingKey } from './typing.js';
import type { ContactBody, CreateTicketBody, FeedbackBody, SurveyBody } from './support.schemas.js';

/** Most messages and pieces of feedback one person can send in an hour. */
export const MAX_SENDS_PER_HOUR = 40;
/** Most messages the public contact form takes from one address in an hour. */
export const MAX_CONTACTS_PER_HOUR = 10;
/** Surveys taken from one address in an hour. Generous: many phones on one mobile network share an address. */
export const MAX_SURVEYS_PER_HOUR = 30;
/** The most messages of one ticket that are read at once. */
const READ_LIMIT = 200;
/** The most tickets that are open for one person at a time: a new one needs an old one solved first. */
export const MAX_OPEN_TICKETS = 5;
/** The most of a person's own feedback that is listed on their Support page. */
const MY_FEEDBACK_LIMIT = 20;

const messageColumns = { id: supportMessages.id, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt };

/**
 * Feedback from traders, the survey, the contact form, and one conversation per person with the team. Everything is kept in
 * the database; the team is also told by email (see SupportNotifier). Reading and answering is done in the admin
 * dashboard, which has its own access rules, so nothing here reads other people's messages.
 */
@Injectable()
export class SupportService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    private readonly notifier: SupportNotifier,
    private readonly activity: ActivityService,
  ) {}

  private async countSend(userId: string): Promise<void> {
    const used = await this.cache.increment(`support:sends:${userId}:${Math.floor(Date.now() / 3_600_000)}`, 3600);
    if (used > MAX_SENDS_PER_HOUR) throw new HttpException('Thank you, that is a lot at once. Try again in a while.', HttpStatus.TOO_MANY_REQUESTS);
  }

  /** A message from the public contact page. */
  async contact(ip: string, { name, email, message, website }: ContactBody): Promise<void> {
    // A bot is told it worked, so it has no reason to try another way.
    if (website) return;
    const used = await this.cache.increment(`support:contact:${ip}:${Math.floor(Date.now() / 3_600_000)}`, 3600);
    if (used > MAX_CONTACTS_PER_HOUR) throw new HttpException('Too many messages. Try again in a while, or email us.', HttpStatus.TOO_MANY_REQUESTS);
    await this.db.insert(contactMessages).values({ name, email, message });
    finishAfterResponse(this.activity.record('sent_contact', null));
  }

  async addSurvey(ip: string, { answers, website }: SurveyBody): Promise<void> {
    if (website) return;
    const used = await this.cache.increment(`support:survey:${ip}:${Math.floor(Date.now() / 3_600_000)}`, 3600);
    if (used > MAX_SURVEYS_PER_HOUR) throw new HttpException('Too many surveys. Try again in a while.', HttpStatus.TOO_MANY_REQUESTS);
    await this.db.insert(surveyResponses).values({ answers });
    finishAfterResponse(this.activity.record('took_survey', null));
    this.notifier.survey(answers);
  }

  /** What this person has sent as feedback, newest first, with the team's answer where there is one. Only their own, never anyone else's. */
  async myFeedback(userId: string) {
    return this.db
      .select({ id: feedback.id, createdAt: feedback.createdAt, category: feedback.category, tool: feedback.tool, rating: feedback.rating, message: feedback.message, reply: feedback.reply, repliedAt: feedback.repliedAt })
      .from(feedback)
      .where(eq(feedback.userId, userId))
      .orderBy(desc(feedback.createdAt), desc(feedback.id))
      .limit(MY_FEEDBACK_LIMIT);
  }

  async addFeedback(user: User, body: FeedbackBody): Promise<void> {
    await this.countSend(user.id);
    await this.db.insert(feedback).values({ userId: user.id, ...body, message: body.message || null });
    this.notifier.feedback(user, body);
    finishAfterResponse(this.activity.record('sent_feedback', user.id));
  }

  /** A person's tickets: the open ones first, then the solved ones (their past tickets), each newest first. Only their own. */
  async tickets(userId: string) {
    const last = this.db
      .selectDistinctOn([supportMessages.ticketId], { ticketId: supportMessages.ticketId, fromTeam: supportMessages.fromTeam, body: supportMessages.body })
      .from(supportMessages)
      .where(eq(supportMessages.userId, userId))
      .orderBy(asc(supportMessages.ticketId), desc(supportMessages.createdAt))
      .as('last');
    const rows = await this.db
      .select({ id: supportTickets.id, number: supportTickets.number, subject: supportTickets.subject, status: supportTickets.status, createdAt: supportTickets.createdAt, updatedAt: supportTickets.updatedAt, resolvedAt: supportTickets.resolvedAt, lastFromTeam: last.fromTeam, lastBody: last.body })
      .from(supportTickets)
      .leftJoin(last, eq(last.ticketId, supportTickets.id))
      .where(eq(supportTickets.userId, userId))
      .orderBy(asc(supportTickets.status), desc(supportTickets.updatedAt))
      .limit(200);
    return rows.map(({ lastFromTeam, lastBody, ...ticket }) => ({ ...ticket, lastBody: lastBody ? lastBody.slice(0, 140) : '', teamReplied: lastFromTeam === true }));
  }

  private async ownTicket(userId: string, ticketId: string) {
    const [ticket] = await this.db.select().from(supportTickets).where(and(eq(supportTickets.id, ticketId), eq(supportTickets.userId, userId))).limit(1);
    if (!ticket) throw new NotFoundException('No such ticket');
    return ticket;
  }

  /** One of the person's tickets with its messages, oldest first. A solved one is still readable. */
  async ticket(userId: string, ticketId: string) {
    const ticket = await this.ownTicket(userId, ticketId);
    const newest = await this.db.select(messageColumns).from(supportMessages).where(eq(supportMessages.ticketId, ticketId)).orderBy(desc(supportMessages.createdAt)).limit(READ_LIMIT);
    return { ticket: { id: ticket.id, number: ticket.number, subject: ticket.subject, status: ticket.status, createdAt: ticket.createdAt, resolvedAt: ticket.resolvedAt, resolvedBy: ticket.resolvedBy }, messages: newest.reverse() };
  }

  /** Opens a ticket: a title and the first message, together. */
  async openTicket(user: User, { subject, body }: CreateTicketBody) {
    await this.countSend(user.id);
    const [open] = await this.db.select({ n: count() }).from(supportTickets).where(and(eq(supportTickets.userId, user.id), eq(supportTickets.status, 'open')));
    if (open!.n >= MAX_OPEN_TICKETS) throw new ConflictException(`You already have ${MAX_OPEN_TICKETS} open tickets. Mark one as solved, or wait for an answer, before opening another.`);
    const ticket = await this.db.transaction(async (tx) => {
      const [created] = await tx.insert(supportTickets).values({ userId: user.id, subject }).returning({ id: supportTickets.id, number: supportTickets.number });
      await tx.insert(supportMessages).values({ userId: user.id, ticketId: created!.id, body });
      return created!;
    });
    this.notifier.chat(user, `Ticket #${ticket.number}: ${subject}\n\n${body}`);
    finishAfterResponse(this.activity.record('opened_ticket', user.id));
    return ticket;
  }

  /** The person writes in one of their own tickets. A solved ticket is closed: to say more, they open a new one. */
  async sendMessage(user: User, ticketId: string, body: string) {
    const ticket = await this.ownTicket(user.id, ticketId);
    if (ticket.status !== 'open') throw new ConflictException('This ticket is solved. Open a new ticket if you need more help.');
    await this.countSend(user.id);
    // Sending ends the typing at once.
    await this.cache.set(typingKey(ticketId), '0', 1);
    const [message] = await this.db.insert(supportMessages).values({ userId: user.id, ticketId, body }).returning(messageColumns);
    await this.db.update(supportTickets).set({ updatedAt: new Date() }).where(eq(supportTickets.id, ticketId));
    this.notifier.chat(user, `Ticket #${ticket.number}: ${ticket.subject}\n\n${body}`);
    finishAfterResponse(this.activity.record('sent_chat', user.id));
    return message!;
  }

  /** The person says it is solved. It moves to their past tickets, where it can still be read. */
  async closeTicket(userId: string, ticketId: string): Promise<void> {
    const ticket = await this.ownTicket(userId, ticketId);
    if (ticket.status !== 'open') return;
    await this.db.update(supportTickets).set({ status: 'resolved', resolvedAt: new Date(), resolvedBy: 'person', updatedAt: new Date() }).where(eq(supportTickets.id, ticketId));
  }

  /** The person is typing in this ticket: the team sees it for a few seconds, and again with each ping. Nothing is stored beyond that. */
  async typing(userId: string, ticketId: string): Promise<void> {
    const ticket = await this.ownTicket(userId, ticketId);
    if (ticket.status === 'open') await this.cache.set(typingKey(ticketId), '1', TYPING_SECONDS);
  }
}
