import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { TokenService } from '@nestjs/authentication';
import { and, count, desc, eq, gte, ilike, isNotNull, isNull, max, or, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { drawings, feedback, indicators, legalAcceptances, refreshTokens, supportMessages, users } from '../db/schema.js';
import type { AdminContext } from './admin-context.js';
import type { UsersQuery } from './admin.schemas.js';
import { AuditService } from './audit.service.js';

const columns = { id: users.id, email: users.email, name: users.name, emailVerifiedAt: users.emailVerifiedAt, suspendedAt: users.suspendedAt, createdAt: users.createdAt, lastSeenAt: users.lastSeenAt };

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
  ) {}

  /** The page of accounts asked for, and the figures for the cards above it (which count everyone, whatever the search or filter). */
  async list({ q, filter, page, pageSize }: UsersQuery) {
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

  async detail(id: string) {
    const user = await this.find(id);
    const [bySymbol, [indicatorCount], [messageCount], [seen], accepted, recentFeedback] = await Promise.all([
      this.db.select({ symbol: drawings.symbol, n: count() }).from(drawings).where(eq(drawings.userId, id)).groupBy(drawings.symbol).orderBy(desc(count())),
      this.db.select({ n: count() }).from(indicators).where(eq(indicators.userId, id)),
      this.db.select({ n: count() }).from(supportMessages).where(eq(supportMessages.userId, id)),
      // A sign-in, or a session being renewed, writes a token: the newest one is when the account was last in use.
      this.db.select({ at: max(refreshTokens.createdAt) }).from(refreshTokens).where(eq(refreshTokens.userId, id)),
      this.db.select({ document: legalAcceptances.document, version: legalAcceptances.version, acceptedAt: legalAcceptances.acceptedAt }).from(legalAcceptances).where(eq(legalAcceptances.userId, id)).orderBy(desc(legalAcceptances.acceptedAt)),
      this.db.select({ id: feedback.id, tool: feedback.tool, rating: feedback.rating, category: feedback.category, message: feedback.message, createdAt: feedback.createdAt }).from(feedback).where(eq(feedback.userId, id)).orderBy(desc(feedback.createdAt)).limit(10),
    ]);
    return { user, lastSeenAt: seen?.at ?? null, drawings: bySymbol, indicators: indicatorCount!.n, messages: messageCount!.n, accepted, feedback: recentFeedback };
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

  /** The account and everything in it. There is no undo. */
  async delete(admin: AdminContext, id: string): Promise<void> {
    const user = await this.findActionable(id);
    await this.tokens.revokeAll(id);
    await this.db.delete(users).where(eq(users.id, id));
    await this.audit.record(admin, 'deleted account', user.email);
  }
}
