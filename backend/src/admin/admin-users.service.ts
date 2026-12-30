import { ConflictException, HttpException, HttpStatus, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { EmailVerificationService, TokenService } from '@nestjs/authentication';
import { and, count, desc, eq, gte, ilike, isNotNull, isNull, max, or, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { activityEvents, drawings, feedback, indicators, legalAcceptances, refreshTokens, supportTickets, users } from '../db/schema.js';
import { describeWait, EmailRateLimiter } from '../email/email-rate-limiter.js';
import { EmailService } from '../email/email.service.js';
import { AccountDeletionService, DELETION_GRACE_MS } from '../users/account-deletion.service.js';
import type { AdminContext } from './admin-context.js';
import type { UsersQuery } from './admin.schemas.js';
import { AuditService } from './audit.service.js';

const columns = { id: users.id, email: users.email, name: users.name, emailVerifiedAt: users.emailVerifiedAt, suspendedAt: users.suspendedAt, createdAt: users.createdAt, lastSeenAt: users.lastSeenAt, deleteAfter: users.deleteAfter };

/** Someone who made a request in the last five minutes is online. */
const ONLINE_MS = 5 * 60_000;
const NEW_DAYS = 7;

/** What an admin sees of accounts, and what they can do to them. Password hashes are never selected. */
@Injectable()
export class AdminUsersService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly emailVerification: EmailVerificationService,
    private readonly email: EmailService,
    private readonly rateLimiter: EmailRateLimiter,
    private readonly deletion: AccountDeletionService,
  ) {}

  /** The page of accounts asked for, and the figures for the cards above it (which count everyone, whatever the search or filter). */
  async list({ q, filter, page, pageSize }: UsersQuery) {
    // Accounts whose 30 days are up are removed from time to time; opening this list is one of the times it is looked at.
    this.deletion.nudge();
    const online = new Date(Date.now() - ONLINE_MS);
    const conditions: (SQL | undefined)[] = [];
    if (q) {
      const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(or(ilike(users.email, pattern), ilike(users.name, pattern)));
    }
    if (filter === 'confirmed') conditions.push(isNotNull(users.emailVerifiedAt));
    if (filter === 'unconfirmed') conditions.push(isNull(users.emailVerifiedAt));
    if (filter === 'suspended') conditions.push(isNotNull(users.suspendedAt));
    if (filter === 'online') conditions.push(gte(users.lastSeenAt, online));
    if (filter === 'new') conditions.push(gte(users.createdAt, new Date(Date.now() - NEW_DAYS * 86_400_000)));
    const where = and(...conditions);
    const [rows, [total], stats] = await Promise.all([
      this.db.select(columns).from(users).where(where).orderBy(desc(users.createdAt), users.id).limit(pageSize).offset((page - 1) * pageSize),
      this.db.select({ n: count() }).from(users).where(where),
      this.stats(online),
    ]);
    // "Online" is worked out here, once, so the dashboard and the card agree on what it means.
    return { users: rows.map((row) => ({ ...row, online: row.lastSeenAt !== null && row.lastSeenAt >= online })), total: total!.n, pageSize, stats };
  }

  /** One pass over the accounts for all the cards. */
  private async stats(online: Date) {
    const since = new Date(Date.now() - NEW_DAYS * 86_400_000);
    const [row] = await this.db
      .select({
        total: count(),
        confirmed: count(users.emailVerifiedAt),
        suspended: count(users.suspendedAt),
        online: sql<number>`count(*) filter (where ${users.lastSeenAt} >= ${online.toISOString()}::timestamptz)::int`,
        newThisWeek: sql<number>`count(*) filter (where ${users.createdAt} >= ${since.toISOString()}::timestamptz)::int`,
      })
      .from(users);
    return { total: row!.total, confirmed: row!.confirmed, unconfirmed: row!.total - row!.confirmed, suspended: row!.suspended, online: Number(row!.online), newThisWeek: Number(row!.newThisWeek) };
  }

  private async find(id: string) {
    const [user] = await this.db.select(columns).from(users).where(eq(users.id, id)).limit(1);
    if (!user) throw new NotFoundException('No such account');
    return user;
  }

  /** Everything on one account's page: who they are, how much they use the product, what they have done lately, and what has been agreed. */
  async detail(id: string) {
    const user = await this.find(id);
    const [bySymbol, byTool, [indicatorCount], tickets, [feedbackCount], [seen], [sessions], accepted, recentFeedback, recent, [preferences]] = await Promise.all([
      this.db.select({ symbol: drawings.symbol, n: count() }).from(drawings).where(eq(drawings.userId, id)).groupBy(drawings.symbol).orderBy(desc(count())),
      this.db.select({ kind: drawings.kind, n: count() }).from(drawings).where(and(eq(drawings.userId, id), isNotNull(drawings.kind))).groupBy(drawings.kind).orderBy(desc(count())).limit(8),
      this.db.select({ n: count() }).from(indicators).where(eq(indicators.userId, id)),
      this.db.select({ id: supportTickets.id, number: supportTickets.number, subject: supportTickets.subject, status: supportTickets.status, updatedAt: supportTickets.updatedAt }).from(supportTickets).where(eq(supportTickets.userId, id)).orderBy(desc(supportTickets.updatedAt)).limit(8),
      this.db.select({ n: count() }).from(feedback).where(eq(feedback.userId, id)),
      // A sign-in, or a session being renewed, writes a token: the newest one is when the account was last in use.
      this.db.select({ at: max(refreshTokens.createdAt) }).from(refreshTokens).where(eq(refreshTokens.userId, id)),
      this.db.select({ n: count() }).from(refreshTokens).where(eq(refreshTokens.userId, id)),
      this.db.select({ document: legalAcceptances.document, version: legalAcceptances.version, acceptedAt: legalAcceptances.acceptedAt }).from(legalAcceptances).where(eq(legalAcceptances.userId, id)).orderBy(desc(legalAcceptances.acceptedAt)),
      this.db.select({ id: feedback.id, tool: feedback.tool, rating: feedback.rating, category: feedback.category, message: feedback.message, createdAt: feedback.createdAt }).from(feedback).where(eq(feedback.userId, id)).orderBy(desc(feedback.createdAt)).limit(10),
      this.db.select({ id: activityEvents.id, kind: activityEvents.kind, createdAt: activityEvents.createdAt }).from(activityEvents).where(eq(activityEvents.userId, id)).orderBy(desc(activityEvents.createdAt), desc(activityEvents.id)).limit(15),
      this.db.select({ theme: users.theme, watchlist: users.watchlist, bookmarks: users.playbookBookmarks }).from(users).where(eq(users.id, id)).limit(1),
    ]);
    return {
      user,
      lastSeenAt: seen?.at ?? null,
      drawings: bySymbol,
      tools: byTool,
      indicators: indicatorCount!.n,
      tickets,
      feedbackSent: feedbackCount!.n,
      sessions: sessions!.n,
      watchlist: preferences?.watchlist?.length ?? 0,
      playbooks: preferences?.bookmarks?.length ?? 0,
      theme: preferences?.theme ?? null,
      /** Whole days left before an account scheduled for deletion goes, or null when none is scheduled. */
      deletesInDays: user.deleteAfter ? Math.max(0, Math.ceil((user.deleteAfter.getTime() - Date.now()) / 86_400_000)) : null,
      accepted,
      feedback: recentFeedback,
      activity: recent,
    };
  }

  private async findActionable(id: string) {
    return this.find(id);
  }

  async suspend(admin: AdminContext, id: string): Promise<void> {
    const user = await this.findActionable(id);
    await this.db.update(users).set({ suspendedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, id));
    await this.tokens.revokeAll(id);
    await this.audit.record(admin, 'suspended account', user.email);
  }

  async unsuspend(admin: AdminContext, id: string): Promise<void> {
    const user = await this.find(id);
    await this.db.update(users).set({ suspendedAt: null, updatedAt: new Date() }).where(eq(users.id, id));
    await this.audit.record(admin, 'lifted suspension', user.email);
  }

  async signOut(admin: AdminContext, id: string): Promise<void> {
    const user = await this.find(id);
    await this.tokens.revokeAll(id);
    await this.audit.record(admin, 'signed out everywhere', user.email);
  }

  async confirmEmail(admin: AdminContext, id: string): Promise<void> {
    const user = await this.find(id);
    if (user.emailVerifiedAt) return;
    await this.db.update(users).set({ emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, id));
    await this.audit.record(admin, 'confirmed email by hand', user.email);
  }

  /** Emails the person their confirmation link (counted in the same hourly and daily allowance as when they ask for it themselves). */
  async sendConfirmation(admin: AdminContext, id: string): Promise<void> {
    const user = await this.find(id);
    if (user.emailVerifiedAt) throw new ConflictException('This email is already confirmed.');
    if (!this.email.isConfigured()) throw new ServiceUnavailableException('Email is not set up on the server, so nothing can be sent.');
    const limit = await this.rateLimiter.consume(user.id, 'verify-email');
    if (!limit.allowed) {
      throw new HttpException({ message: `Too many confirmation emails have been sent to this person. Try again in ${describeWait(limit.retryAfterSeconds)}.` }, HttpStatus.TOO_MANY_REQUESTS);
    }
    await this.emailVerification.send({ id: user.id, email: user.email });
    await this.audit.record(admin, 'sent a confirmation email', user.email);
  }

  /**
   * Starts the 30 days. From now the account is closed (it cannot sign in, and everything signed in is ended); when the time is up it is
   * deleted for good, and until then an admin can cancel. Scheduling it again changes nothing.
   */
  async scheduleDeletion(admin: AdminContext, id: string): Promise<void> {
    const user = await this.find(id);
    if (user.deleteAfter) return;
    await this.db.update(users).set({ deleteAfter: new Date(Date.now() + DELETION_GRACE_MS), updatedAt: new Date() }).where(eq(users.id, id));
    await this.tokens.revokeAll(id);
    await this.audit.record(admin, 'scheduled account for deletion in 30 days', user.email);
  }

  async cancelDeletion(admin: AdminContext, id: string): Promise<void> {
    const user = await this.find(id);
    if (!user.deleteAfter) return;
    await this.db.update(users).set({ deleteAfter: null, updatedAt: new Date() }).where(eq(users.id, id));
    await this.audit.record(admin, 'cancelled the scheduled deletion', user.email);
  }
}
