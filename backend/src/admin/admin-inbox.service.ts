import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, count, desc, eq, isNotNull, isNull, max, min, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { contactMessages, feedback, supportMessages, supportNotes, supportThreads, surveyResponses, users } from '../db/schema.js';
import type { AdminContext } from './admin-context.js';
import type { InboxQuery } from './admin.schemas.js';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import { typingKey } from '../support/typing.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AuditService } from './audit.service.js';

const messageColumns = { id: supportMessages.id, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt };
const READ_LIMIT = 200;
const NOTES_LIMIT = 50;

export type ConversationStatus = 'waiting' | 'answered' | 'resolved';

/** Resolved only while nothing has been said since it was marked so. */
export function statusOf(fromTeam: boolean, lastMessageAt: Date, resolvedAt: Date | null): ConversationStatus {
  if (resolvedAt && resolvedAt >= lastMessageAt) return 'resolved';
  return fromTeam ? 'answered' : 'waiting';
}
const SURVEY_LIMIT = 5000;

/** What traders have sent: chat, feedback, the contact form and the survey. */
@Injectable()
export class AdminInboxService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly audit: AuditService,
    private readonly stats: AdminStatsService,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
  ) {}

  /**
   * Each conversation with its last message and where it stands: Waiting (the person wrote last), Answered (the team did) or Resolved
   * (marked so, and the person has not written since). Those waiting come first, newest first.
   */
  async conversations() {
    const last = this.db
      .selectDistinctOn([supportMessages.userId], { userId: supportMessages.userId, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt })
      .from(supportMessages)
      .orderBy(asc(supportMessages.userId), desc(supportMessages.createdAt))
      .as('last');
    const rows = await this.db
      .select({ userId: last.userId, email: users.email, name: users.name, fromTeam: last.fromTeam, body: last.body, createdAt: last.createdAt, resolvedAt: supportThreads.resolvedAt })
      .from(last)
      .innerJoin(users, eq(users.id, last.userId))
      .leftJoin(supportThreads, eq(supportThreads.userId, last.userId))
      .orderBy(asc(last.fromTeam), desc(last.createdAt))
      .limit(READ_LIMIT);
    const conversations = rows.map(({ resolvedAt, ...row }) => ({ ...row, status: statusOf(row.fromTeam, row.createdAt, resolvedAt) }));
    const counts = { all: conversations.length, waiting: 0, answered: 0, resolved: 0 };
    for (const c of conversations) counts[c.status]++;
    return { conversations, counts };
  }

  /** One conversation, with who it is with, where it stands, and the team's own notes on it. */
  async conversation(userId: string) {
    const [person] = await this.db
      .select({ id: users.id, email: users.email, name: users.name, createdAt: users.createdAt, emailVerifiedAt: users.emailVerifiedAt, suspendedAt: users.suspendedAt, lastSeenAt: users.lastSeenAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!person) throw new NotFoundException('No such conversation');
    const [newest, [thread], [total], [first], notes] = await Promise.all([
      this.db.select(messageColumns).from(supportMessages).where(eq(supportMessages.userId, userId)).orderBy(desc(supportMessages.createdAt)).limit(READ_LIMIT),
      this.db.select({ resolvedAt: supportThreads.resolvedAt }).from(supportThreads).where(eq(supportThreads.userId, userId)).limit(1),
      this.db.select({ n: count() }).from(supportMessages).where(eq(supportMessages.userId, userId)),
      this.db.select({ at: min(supportMessages.createdAt) }).from(supportMessages).where(eq(supportMessages.userId, userId)),
      this.db.select({ id: supportNotes.id, adminEmail: supportNotes.adminEmail, body: supportNotes.body, createdAt: supportNotes.createdAt }).from(supportNotes).where(eq(supportNotes.userId, userId)).orderBy(desc(supportNotes.createdAt)).limit(NOTES_LIMIT),
    ]);
    if (!newest.length) throw new NotFoundException('No such conversation');
    const lastMessage = newest[0]!;
    return {
      person: { ...person, online: person.lastSeenAt !== null && Date.now() - person.lastSeenAt.getTime() < 5 * 60_000 },
      messages: newest.reverse(),
      status: statusOf(lastMessage.fromTeam, lastMessage.createdAt, thread?.resolvedAt ?? null),
      messageCount: total!.n,
      startedAt: first!.at,
      notes,
    };
  }

  /**
   * What the open conversation's page asks every few seconds: is the person typing right now, and how many messages are there (a change
   * means something new arrived, and the page reads the conversation again). Light on purpose: one flag from the cache and one count.
   */
  async pulse(userId: string) {
    const [typing, [row]] = await Promise.all([
      this.cache.get(typingKey(userId)),
      this.db.select({ messages: count(), last: max(supportMessages.createdAt) }).from(supportMessages).where(eq(supportMessages.userId, userId)),
    ]);
    return { typing: typing === '1', messages: row!.messages, lastMessageAt: row!.last };
  }

  /** Marks the conversation resolved, or open again. A new message from the person reopens it by itself. */
  async setResolved(admin: AdminContext, userId: string, resolved: boolean): Promise<void> {
    const { person } = await this.conversation(userId);
    if (resolved) {
      await this.db.insert(supportThreads).values({ userId, resolvedAt: new Date() }).onConflictDoUpdate({ target: supportThreads.userId, set: { resolvedAt: new Date() } });
    } else {
      await this.db.delete(supportThreads).where(eq(supportThreads.userId, userId));
    }
    await this.audit.record(admin, resolved ? 'resolved a support chat' : 'reopened a support chat', person.email);
    this.stats.forget();
  }

  /** A note for the team about this conversation. The person never sees it. */
  async addNote(admin: AdminContext, userId: string, body: string) {
    const { person } = await this.conversation(userId);
    const [note] = await this.db.insert(supportNotes).values({ userId, adminEmail: admin.email, body }).returning({ id: supportNotes.id, adminEmail: supportNotes.adminEmail, body: supportNotes.body, createdAt: supportNotes.createdAt });
    await this.audit.record(admin, 'added an internal note to a support chat', person.email);
    return note!;
  }

  /** The team answers conversations; it does not open them. */
  async reply(admin: AdminContext, userId: string, body: string) {
    const { person } = await this.conversation(userId);
    const [message] = await this.db.insert(supportMessages).values({ userId, body, fromTeam: true }).returning(messageColumns);
    await this.audit.record(admin, 'replied in support chat', person.email);
    this.stats.forget();
    return message!;
  }

  /** Feedback a page at a time, with the figures for the cards above it (which count everything, whichever tab is open). */
  async feedback({ show, page, pageSize }: InboxQuery) {
    const where = show === 'open' ? isNull(feedback.handledAt) : show === 'handled' ? isNotNull(feedback.handledAt) : undefined;
    const [rows, [total], ratings, [stats]] = await Promise.all([
      this.db
        .select({ id: feedback.id, userId: feedback.userId, email: users.email, name: users.name, source: feedback.source, category: feedback.category, tool: feedback.tool, rating: feedback.rating, message: feedback.message, handledAt: feedback.handledAt, createdAt: feedback.createdAt })
        .from(feedback)
        .innerJoin(users, eq(users.id, feedback.userId))
        .where(where)
        .orderBy(desc(feedback.createdAt), desc(feedback.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db.select({ n: count() }).from(feedback).where(where),
      this.db.select({ tool: feedback.tool, rating: feedback.rating, n: count() }).from(feedback).groupBy(feedback.tool, feedback.rating),
      this.db
        .select({
          total: count(),
          open: sql<number>`count(*) filter (where ${feedback.handledAt} is null)::int`,
          up: sql<number>`count(*) filter (where ${feedback.rating} = 'up')::int`,
          down: sql<number>`count(*) filter (where ${feedback.rating} = 'down')::int`,
        })
        .from(feedback),
    ]);
    return {
      feedback: rows,
      total: total!.n,
      pageSize,
      ratings: ratings.filter((r) => r.tool && r.rating),
      stats: { total: stats!.total, open: Number(stats!.open), handled: stats!.total - Number(stats!.open), up: Number(stats!.up), down: Number(stats!.down) },
    };
  }

  async setFeedbackHandled(admin: AdminContext, id: string, handled: boolean): Promise<void> {
    const rows = await this.db.update(feedback).set({ handledAt: handled ? new Date() : null }).where(eq(feedback.id, id)).returning({ id: feedback.id });
    if (!rows.length) throw new NotFoundException();
    await this.audit.record(admin, handled ? 'marked feedback handled' : 'reopened feedback');
    this.stats.forget();
  }

  async contacts({ show, page, pageSize }: InboxQuery) {
    const where = show === 'open' ? isNull(contactMessages.handledAt) : show === 'handled' ? isNotNull(contactMessages.handledAt) : undefined;
    const [contacts, [total]] = await Promise.all([
      this.db.select().from(contactMessages).where(where).orderBy(desc(contactMessages.createdAt)).limit(pageSize).offset((page - 1) * pageSize),
      this.db.select({ n: count() }).from(contactMessages).where(where),
    ]);
    return { contacts, total: total!.n, pageSize };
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
