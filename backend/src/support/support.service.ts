import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc, eq } from 'drizzle-orm';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Database } from '../db/database.js';
import { contactMessages, feedback, supportMessages, surveyResponses } from '../db/schema.js';
import type { User } from '../users/users.repository.js';
import { ActivityService } from '../activity/activity.service.js';
import { finishAfterResponse } from '../runtime.js';
import { SupportNotifier } from './support-notifier.js';
import { TYPING_SECONDS, typingKey } from './typing.js';
import type { ContactBody, FeedbackBody, SurveyBody } from './support.schemas.js';

/** Most messages and pieces of feedback one person can send in an hour. */
export const MAX_SENDS_PER_HOUR = 40;
/** Most messages the public contact form takes from one address in an hour. */
export const MAX_CONTACTS_PER_HOUR = 10;
/** Surveys taken from one address in an hour. Generous: many phones on one mobile network share an address. */
export const MAX_SURVEYS_PER_HOUR = 30;
/** The most of a conversation, and of the feedback, that is read at once. */
const READ_LIMIT = 200;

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

  async addFeedback(user: User, body: FeedbackBody): Promise<void> {
    await this.countSend(user.id);
    await this.db.insert(feedback).values({ userId: user.id, ...body, message: body.message || null });
    this.notifier.feedback(user, body);
    finishAfterResponse(this.activity.record('sent_feedback', user.id));
  }

  /** The newest part of a person's conversation, oldest first. */
  async messages(userId: string) {
    const newest = await this.db.select(messageColumns).from(supportMessages).where(eq(supportMessages.userId, userId)).orderBy(desc(supportMessages.createdAt)).limit(READ_LIMIT);
    return newest.reverse();
  }

  /** The person is typing in the chat: the team sees it for a few seconds, and again with each ping. Nothing is stored beyond that. */
  async typing(userId: string): Promise<void> {
    await this.cache.set(typingKey(userId), '1', TYPING_SECONDS);
  }

  async send(user: User, body: string) {
    await this.countSend(user.id);
    // Sending ends the typing at once.
    await this.cache.set(typingKey(user.id), '0', 1);
    const [message] = await this.db.insert(supportMessages).values({ userId: user.id, body }).returning(messageColumns);
    this.notifier.chat(user, body);
    finishAfterResponse(this.activity.record('sent_chat', user.id));
    return message!;
  }
}
