import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, count, desc, eq, isNotNull, isNull, max, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { contactMessages, feedback, supportMessages, supportNotes, supportTickets, surveyResponses, users } from '../db/schema.js';
import type { AdminContext } from './admin-context.js';
import type { Env } from '../config/env.js';
import { EmailService } from '../email/email.service.js';
import type { InboxQuery } from './admin.schemas.js';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import { typingKey } from '../support/typing.js';
import { finishAfterResponse } from '../runtime.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AuditService } from './audit.service.js';

const messageColumns = { id: supportMessages.id, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt };
const READ_LIMIT = 200;
const NOTES_LIMIT = 50;

export type TicketStatus = 'waiting' | 'answered' | 'resolved';

/** Where a ticket stands: Waiting (open, and the person wrote last), Answered (open, and the team did) or Resolved (closed). */
export function ticketStatus(status: 'open' | 'resolved', lastFromTeam: boolean): TicketStatus {
  if (status === 'resolved') return 'resolved';
  return lastFromTeam ? 'answered' : 'waiting';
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
    private readonly email: EmailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Every ticket with its last message and where it stands. Those waiting for the team come first, then the answered ones, then the resolved. */
  async tickets() {
    const last = this.db
      .selectDistinctOn([supportMessages.ticketId], { ticketId: supportMessages.ticketId, fromTeam: supportMessages.fromTeam, body: supportMessages.body, createdAt: supportMessages.createdAt })
      .from(supportMessages)
      .orderBy(asc(supportMessages.ticketId), desc(supportMessages.createdAt))
      .as('last');
    const rows = await this.db
      .select({
        id: supportTickets.id,
        number: supportTickets.number,
        subject: supportTickets.subject,
        status: supportTickets.status,
        userId: supportTickets.userId,
        email: users.email,
        name: users.name,
        fromTeam: last.fromTeam,
        body: last.body,
        createdAt: last.createdAt,
        updatedAt: supportTickets.updatedAt,
      })
      .from(supportTickets)
      .innerJoin(users, eq(users.id, supportTickets.userId))
      .innerJoin(last, eq(last.ticketId, supportTickets.id))
      .orderBy(desc(supportTickets.updatedAt))
      .limit(READ_LIMIT * 5);
    const order = { waiting: 0, answered: 1, resolved: 2 } as const;
    const tickets = rows.map((row) => ({ ...row, status: ticketStatus(row.status, row.fromTeam) })).sort((a, b) => order[a.status] - order[b.status] || b.updatedAt.getTime() - a.updatedAt.getTime());
    const counts = { all: tickets.length, waiting: 0, answered: 0, resolved: 0 };
    for (const ticket of tickets) counts[ticket.status]++;
    return { tickets, counts };
  }

  /** One ticket: what it is about, who it is from, every message, the team's notes, and the person's other tickets. */
  async ticket(id: string) {
    const [ticket] = await this.db.select().from(supportTickets).where(eq(supportTickets.id, id)).limit(1);
    if (!ticket) throw new NotFoundException('No such ticket');
    const [[person], newest, [total], notes, others] = await Promise.all([
      this.db
        .select({ id: users.id, email: users.email, name: users.name, createdAt: users.createdAt, emailVerifiedAt: users.emailVerifiedAt, suspendedAt: users.suspendedAt, lastSeenAt: users.lastSeenAt })
        .from(users)
        .where(eq(users.id, ticket.userId))
        .limit(1),
      this.db.select(messageColumns).from(supportMessages).where(eq(supportMessages.ticketId, id)).orderBy(desc(supportMessages.createdAt)).limit(READ_LIMIT),
      this.db.select({ n: count() }).from(supportMessages).where(eq(supportMessages.ticketId, id)),
      this.db.select({ id: supportNotes.id, adminEmail: supportNotes.adminEmail, body: supportNotes.body, createdAt: supportNotes.createdAt }).from(supportNotes).where(eq(supportNotes.ticketId, id)).orderBy(desc(supportNotes.createdAt)).limit(NOTES_LIMIT),
      this.db.select({ id: supportTickets.id, number: supportTickets.number, subject: supportTickets.subject, status: supportTickets.status }).from(supportTickets).where(eq(supportTickets.userId, ticket.userId)).orderBy(desc(supportTickets.createdAt)).limit(10),
    ]);
    const messages = newest.reverse();
    const lastFromTeam = messages.at(-1)?.fromTeam ?? false;
    return {
      ticket: { id: ticket.id, number: ticket.number, subject: ticket.subject, status: ticketStatus(ticket.status, lastFromTeam), open: ticket.status === 'open', createdAt: ticket.createdAt, resolvedAt: ticket.resolvedAt, resolvedBy: ticket.resolvedBy },
      person: { ...person!, online: person!.lastSeenAt !== null && Date.now() - person!.lastSeenAt.getTime() < 5 * 60_000 },
      messages,
      messageCount: total!.n,
      notes,
      otherTickets: others.filter((other) => other.id !== id),
    };
  }

  /**
   * What the open ticket's page asks every few seconds: is the person typing right now, and how many messages are there (a change means something
   * new arrived, and the page reads the ticket again). Light on purpose: one flag from the cache and one count.
   */
  async pulse(id: string) {
    const [typing, [row]] = await Promise.all([
      this.cache.get(typingKey(id)),
      this.db.select({ messages: count(), last: max(supportMessages.createdAt) }).from(supportMessages).where(eq(supportMessages.ticketId, id)),
    ]);
    return { typing: typing === '1', messages: row!.messages, lastMessageAt: row!.last };
  }

  /** Marks the ticket resolved (closed), or open again. */
  async setResolved(admin: AdminContext, id: string, resolved: boolean): Promise<void> {
    const { ticket, person } = await this.ticket(id);
    if (ticket.open === !resolved) return;
    await this.db
      .update(supportTickets)
      .set(resolved ? { status: 'resolved', resolvedAt: new Date(), resolvedBy: 'team', updatedAt: new Date() } : { status: 'open', resolvedAt: null, resolvedBy: null, updatedAt: new Date() })
      .where(eq(supportTickets.id, id));
    await this.audit.record(admin, resolved ? `resolved ticket #${ticket.number}` : `reopened ticket #${ticket.number}`, person.email);
    this.stats.forget();
  }

  /** A note for the team about this ticket. The person never sees it. */
  async addNote(admin: AdminContext, id: string, body: string) {
    const { ticket, person } = await this.ticket(id);
    const [note] = await this.db.insert(supportNotes).values({ userId: person.id, ticketId: id, adminEmail: admin.email, body }).returning({ id: supportNotes.id, adminEmail: supportNotes.adminEmail, body: supportNotes.body, createdAt: supportNotes.createdAt });
    await this.audit.record(admin, `added an internal note to ticket #${ticket.number}`, person.email);
    return note!;
  }

  /** The team answers a ticket. A resolved ticket is closed: it has to be reopened first. */
  async reply(admin: AdminContext, id: string, body: string) {
    const { ticket, person } = await this.ticket(id);
    if (!ticket.open) throw new ConflictException('This ticket is resolved. Reopen it to reply.');
    const [message] = await this.db.insert(supportMessages).values({ userId: person.id, ticketId: id, body, fromTeam: true }).returning(messageColumns);
    await this.db.update(supportTickets).set({ updatedAt: new Date() }).where(eq(supportTickets.id, id));
    this.stats.forget();
    await this.audit.record(admin, `replied to ticket #${ticket.number}`, person.email);
    this.tellPerson(person, 'chat', `/support/${id}`);
    return message!;
  }

  /**
   * Lets the person know there is a reply, by email, so they do not have to keep the chat open to find out. Not when they are here right now
   * (they will see it), and never more than once an hour for one person, however many messages go out. The email does not say what was written.
   */
  private tellPerson(person: { id: string; email: string; name: string | null; lastSeenAt: Date | null }, about: 'chat' | 'feedback' = 'chat', page = '/support'): void {
    const url = this.config.get('APP_URL', { infer: true });
    if (!this.email.isConfigured() || !url) return;
    if (person.lastSeenAt && Date.now() - person.lastSeenAt.getTime() < 5 * 60_000) return;
    const hour = Math.floor(Date.now() / 3_600_000);
    finishAfterResponse(
      this.cache
        .increment(`support:${about}-reply-email:${person.id}:${hour}`, 3600)
        .then((used) => {
          if (used <= 1) this.email.sendInBackground(about === 'chat' ? 'team-reply' : 'feedback-reply', person.email, { name: person.name ?? 'there', url: `${url}${page}` });
        })
        .catch(() => undefined),
    );
  }

  /**
   * Answers a piece of feedback. Feedback is not a ticket, so the answer is not a support chat message: it is kept on the feedback itself and
   * shown to the person under that feedback on their Support page. The feedback is marked handled and replied (answering again replaces the
   * answer), and the person is emailed that there is an answer.
   */
  async replyToFeedback(admin: AdminContext, feedbackId: string, body: string): Promise<void> {
    const [item] = await this.db
      .select({ id: feedback.id, userId: feedback.userId, email: users.email, name: users.name, lastSeenAt: users.lastSeenAt })
      .from(feedback)
      .innerJoin(users, eq(users.id, feedback.userId))
      .where(eq(feedback.id, feedbackId))
      .limit(1);
    if (!item) throw new NotFoundException();
    const now = new Date();
    await this.db.update(feedback).set({ reply: body, repliedAt: now, handledAt: sql`coalesce(${feedback.handledAt}, ${now.toISOString()}::timestamptz)` }).where(eq(feedback.id, feedbackId));
    await this.audit.record(admin, 'answered feedback', item.email);
    this.stats.forget();
    this.tellPerson({ id: item.userId, email: item.email, name: item.name, lastSeenAt: item.lastSeenAt }, 'feedback');
  }

  /** Feedback a page at a time, with the figures for the cards above it (which count everything, whichever tab is open). */
  async feedback({ show, page, pageSize }: InboxQuery) {
    const where = show === 'open' ? isNull(feedback.handledAt) : show === 'handled' ? isNotNull(feedback.handledAt) : undefined;
    const [rows, [total], ratings, [stats]] = await Promise.all([
      this.db
        .select({ id: feedback.id, userId: feedback.userId, email: users.email, name: users.name, source: feedback.source, category: feedback.category, tool: feedback.tool, rating: feedback.rating, message: feedback.message, handledAt: feedback.handledAt, reply: feedback.reply, repliedAt: feedback.repliedAt, createdAt: feedback.createdAt })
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
