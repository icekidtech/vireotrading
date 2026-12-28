import { ForbiddenException, HttpException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import { contactMessages, feedback, supportMessages, surveyResponses, users } from '../db/schema.js';
import type { User } from '../users/users.repository.js';
import type { ContactBody, FeedbackBody, SurveyBody } from './support.schemas.js';

/** Most messages and pieces of feedback one person can send in an hour. */
export const MAX_SENDS_PER_HOUR = 40;
/** Most messages the public contact form takes from one address in an hour. */
export const MAX_CONTACTS_PER_HOUR = 10;
/** Surveys taken from one address in an hour. Generous: many phones on one mobile network share an address. */
export const MAX_SURVEYS_PER_HOUR = 30;
/** The most survey responses read at once. */
const SURVEY_READ_LIMIT = 1000;
/** The most of a conversation, and of the feedback, that is read at once. */
const READ_LIMIT = 200;

const messageColumns = { id: supportMessages.id, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt };

/**
 * Feedback from traders, and one conversation per person with the team. The team are the accounts whose address is in
 * SUPPORT_TEAM_EMAILS and has been confirmed: an unconfirmed address proves nothing about who signed up with it.
 */
@Injectable()
export class SupportService {
  private readonly team: Set<string>;

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    config: ConfigService<Env, true>,
  ) {
    this.team = new Set(config.get('SUPPORT_TEAM_EMAILS', { infer: true }));
  }

  isTeam(user: User): boolean {
    return user.emailVerified && this.team.has(user.email.toLowerCase());
  }

  private requireTeam(user: User): void {
    if (!this.isTeam(user)) throw new ForbiddenException('Only the team can see this');
  }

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
  }

  async addSurvey(ip: string, { answers, website }: SurveyBody): Promise<void> {
    if (website) return;
    const used = await this.cache.increment(`support:survey:${ip}:${Math.floor(Date.now() / 3_600_000)}`, 3600);
    if (used > MAX_SURVEYS_PER_HOUR) throw new HttpException('Too many surveys. Try again in a while.', HttpStatus.TOO_MANY_REQUESTS);
    await this.db.insert(surveyResponses).values({ answers });
  }

  async surveys(user: User) {
    this.requireTeam(user);
    return this.db.select().from(surveyResponses).orderBy(desc(surveyResponses.createdAt)).limit(SURVEY_READ_LIMIT);
  }

  async addFeedback(userId: string, body: FeedbackBody): Promise<void> {
    await this.countSend(userId);
    await this.db.insert(feedback).values({ userId, ...body, message: body.message || null });
  }

  /** The newest part of a person's conversation, oldest first. */
  async messages(userId: string) {
    const newest = await this.db.select(messageColumns).from(supportMessages).where(eq(supportMessages.userId, userId)).orderBy(desc(supportMessages.createdAt)).limit(READ_LIMIT);
    return newest.reverse();
  }

  async send(userId: string, body: string) {
    await this.countSend(userId);
    const [message] = await this.db.insert(supportMessages).values({ userId, body }).returning(messageColumns);
    return message!;
  }

  /** What the team reads: the latest feedback, and each conversation with its last message. */
  async inbox(user: User) {
    this.requireTeam(user);
    const latestFeedback = await this.db
      .select({ id: feedback.id, email: users.email, source: feedback.source, category: feedback.category, tool: feedback.tool, rating: feedback.rating, message: feedback.message, createdAt: feedback.createdAt })
      .from(feedback)
      .innerJoin(users, eq(users.id, feedback.userId))
      .orderBy(desc(feedback.createdAt))
      .limit(READ_LIMIT);
    const last = this.db
      .selectDistinctOn([supportMessages.userId], { userId: supportMessages.userId, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt })
      .from(supportMessages)
      .orderBy(asc(supportMessages.userId), desc(supportMessages.createdAt))
      .as('last');
    const threads = await this.db
      .select({ userId: last.userId, email: users.email, fromTeam: last.fromTeam, body: last.body, createdAt: last.createdAt })
      .from(last)
      .innerJoin(users, eq(users.id, last.userId))
      .orderBy(desc(last.createdAt))
      .limit(READ_LIMIT);
    const contacts = await this.db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(READ_LIMIT);
    return { contacts, feedback: latestFeedback, threads };
  }

  async thread(user: User, userId: string) {
    this.requireTeam(user);
    return this.messages(userId);
  }

  async reply(user: User, userId: string, body: string) {
    this.requireTeam(user);
    // The team answers conversations; it does not open them.
    const [found] = await this.db.select({ count: sql<number>`count(*)::int` }).from(supportMessages).where(eq(supportMessages.userId, userId));
    if (!found?.count) throw new NotFoundException('No such conversation');
    const [message] = await this.db.insert(supportMessages).values({ userId, body, fromTeam: true }).returning(messageColumns);
    return message!;
  }
}
