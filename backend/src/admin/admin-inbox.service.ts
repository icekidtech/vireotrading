import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, count, desc, eq, isNull } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { contactMessages, feedback, supportMessages, surveyResponses, users } from '../db/schema.js';
import type { AdminContext } from './admin-context.js';
import { PAGE_SIZE, type InboxQuery } from './admin.schemas.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AuditService } from './audit.service.js';

const messageColumns = { id: supportMessages.id, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt };
const READ_LIMIT = 200;
const SURVEY_LIMIT = 5000;

/** What traders have sent: chat, feedback, the contact form and the survey. */
@Injectable()
export class AdminInboxService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly audit: AuditService,
    private readonly stats: AdminStatsService,
  ) {}

  /** Each conversation with its last message; those waiting for an answer first. */
  async conversations() {
    const last = this.db
      .selectDistinctOn([supportMessages.userId], { userId: supportMessages.userId, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt })
      .from(supportMessages)
      .orderBy(asc(supportMessages.userId), desc(supportMessages.createdAt))
      .as('last');
    const conversations = await this.db
      .select({ userId: last.userId, email: users.email, name: users.name, fromTeam: last.fromTeam, body: last.body, createdAt: last.createdAt })
      .from(last)
      .innerJoin(users, eq(users.id, last.userId))
      .orderBy(asc(last.fromTeam), desc(last.createdAt))
      .limit(READ_LIMIT);
    return { conversations };
  }

  async conversation(userId: string) {
    const [person] = await this.db.select({ id: users.id, email: users.email, name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
    if (!person) throw new NotFoundException('No such conversation');
    const newest = await this.db.select(messageColumns).from(supportMessages).where(eq(supportMessages.userId, userId)).orderBy(desc(supportMessages.createdAt)).limit(READ_LIMIT);
    if (!newest.length) throw new NotFoundException('No such conversation');
    return { person, messages: newest.reverse() };
  }

  /** The team answers conversations; it does not open them. */
  async reply(admin: AdminContext, userId: string, body: string) {
    const { person } = await this.conversation(userId);
    const [message] = await this.db.insert(supportMessages).values({ userId, body, fromTeam: true }).returning(messageColumns);
    await this.audit.record(admin, 'replied in support chat', person.email);
    this.stats.forget();
    return message!;
  }

  async feedback({ show, page }: InboxQuery) {
    const where = show === 'open' ? isNull(feedback.handledAt) : undefined;
    const [rows, [total], ratings] = await Promise.all([
      this.db
      .select({ id: feedback.id, userId: feedback.userId, email: users.email, source: feedback.source, category: feedback.category, tool: feedback.tool, rating: feedback.rating, message: feedback.message, handledAt: feedback.handledAt, createdAt: feedback.createdAt })
      .from(feedback)
      .innerJoin(users, eq(users.id, feedback.userId))
      .where(where)
      .orderBy(desc(feedback.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
      this.db.select({ n: count() }).from(feedback).where(where),
      this.db.select({ tool: feedback.tool, rating: feedback.rating, n: count() }).from(feedback).groupBy(feedback.tool, feedback.rating),
    ]);
    return { feedback: rows, total: total!.n, pageSize: PAGE_SIZE, ratings: ratings.filter((r) => r.tool && r.rating) };
  }

  async setFeedbackHandled(admin: AdminContext, id: string, handled: boolean): Promise<void> {
    const rows = await this.db.update(feedback).set({ handledAt: handled ? new Date() : null }).where(eq(feedback.id, id)).returning({ id: feedback.id });
    if (!rows.length) throw new NotFoundException();
    await this.audit.record(admin, handled ? 'marked feedback handled' : 'reopened feedback');
    this.stats.forget();
  }

  async contacts({ show, page }: InboxQuery) {
    const where = show === 'open' ? isNull(contactMessages.handledAt) : undefined;
    const [contacts, [total]] = await Promise.all([
      this.db.select().from(contactMessages).where(where).orderBy(desc(contactMessages.createdAt)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
      this.db.select({ n: count() }).from(contactMessages).where(where),
    ]);
    return { contacts, total: total!.n, pageSize: PAGE_SIZE };
  }

  async setContactHandled(admin: AdminContext, id: string, handled: boolean): Promise<void> {
    const [row] = await this.db.update(contactMessages).set({ handledAt: handled ? new Date() : null }).where(eq(contactMessages.id, id)).returning({ email: contactMessages.email });
    if (!row) throw new NotFoundException();
    await this.audit.record(admin, handled ? 'marked contact message handled' : 'reopened contact message', row.email);
    this.stats.forget();
  }

  async survey() {
    const responses = await this.db.select().from(surveyResponses).orderBy(desc(surveyResponses.createdAt)).limit(SURVEY_LIMIT);
    return { responses };
  }
}
