import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { TokenService } from '@nestjs/authentication';
import { and, count, desc, eq, ilike, isNotNull, isNull, max, or, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { drawings, feedback, indicators, legalAcceptances, refreshTokens, supportMessages, users } from '../db/schema.js';
import type { User } from '../users/users.repository.js';
import { PAGE_SIZE, type UsersQuery } from './admin.schemas.js';
import { AuditService } from './audit.service.js';

const columns = { id: users.id, email: users.email, name: users.name, role: users.role, emailVerifiedAt: users.emailVerifiedAt, suspendedAt: users.suspendedAt, createdAt: users.createdAt };

/** What an admin sees of accounts, and what they can do to them. Password hashes are never selected. */
@Injectable()
export class AdminUsersService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async list({ q, filter, page }: UsersQuery) {
    const conditions: (SQL | undefined)[] = [];
    if (q) {
      const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(or(ilike(users.email, pattern), ilike(users.name, pattern)));
    }
    if (filter === 'admins') conditions.push(eq(users.role, 'admin'));
    if (filter === 'suspended') conditions.push(isNotNull(users.suspendedAt));
    if (filter === 'unconfirmed') conditions.push(isNull(users.emailVerifiedAt));
    const where = and(...conditions);
    const rows = await this.db.select(columns).from(users).where(where).orderBy(desc(users.createdAt), users.id).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE);
    const [total] = await this.db.select({ n: count() }).from(users).where(where);
    return { users: rows, total: total!.n, pageSize: PAGE_SIZE };
  }

  private async find(id: string) {
    const [user] = await this.db.select(columns).from(users).where(eq(users.id, id)).limit(1);
    if (!user) throw new NotFoundException('No such account');
    return user;
  }

  async detail(id: string) {
    const user = await this.find(id);
    const bySymbol = await this.db.select({ symbol: drawings.symbol, n: count() }).from(drawings).where(eq(drawings.userId, id)).groupBy(drawings.symbol).orderBy(desc(count()));
    const [indicatorCount] = await this.db.select({ n: count() }).from(indicators).where(eq(indicators.userId, id));
    const [messageCount] = await this.db.select({ n: count() }).from(supportMessages).where(eq(supportMessages.userId, id));
    // A sign-in, or a session being renewed, writes a token: the newest one is when the account was last in use.
    const [seen] = await this.db.select({ at: max(refreshTokens.createdAt) }).from(refreshTokens).where(eq(refreshTokens.userId, id));
    const accepted = await this.db.select({ document: legalAcceptances.document, version: legalAcceptances.version, acceptedAt: legalAcceptances.acceptedAt }).from(legalAcceptances).where(eq(legalAcceptances.userId, id)).orderBy(desc(legalAcceptances.acceptedAt));
    const recentFeedback = await this.db.select({ id: feedback.id, tool: feedback.tool, rating: feedback.rating, category: feedback.category, message: feedback.message, createdAt: feedback.createdAt }).from(feedback).where(eq(feedback.userId, id)).orderBy(desc(feedback.createdAt)).limit(10);
    return { user, lastSeenAt: seen?.at ?? null, drawings: bySymbol, indicators: indicatorCount!.n, messages: messageCount!.n, accepted, feedback: recentFeedback };
  }

  /** Nobody can lock out themselves or another admin: the role has to be taken away first, which is its own decision. */
  private async findActionable(admin: User, id: string) {
    const user = await this.find(id);
    if (user.id === admin.id) throw new ConflictException('You cannot do this to your own account.');
    if (user.role === 'admin') throw new ConflictException('This account is an admin. Remove the admin role first.');
    return user;
  }

  async suspend(admin: User, id: string): Promise<void> {
    const user = await this.findActionable(admin, id);
    await this.db.update(users).set({ suspendedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, id));
    await this.tokens.revokeAll(id);
    await this.audit.record(admin, 'suspended account', user.email);
  }

  async unsuspend(admin: User, id: string): Promise<void> {
    const user = await this.find(id);
    await this.db.update(users).set({ suspendedAt: null, updatedAt: new Date() }).where(eq(users.id, id));
    await this.audit.record(admin, 'lifted suspension', user.email);
  }

  async signOut(admin: User, id: string): Promise<void> {
    const user = await this.find(id);
    await this.tokens.revokeAll(id);
    await this.audit.record(admin, 'signed out everywhere', user.email);
  }

  async confirmEmail(admin: User, id: string): Promise<void> {
    const user = await this.find(id);
    if (user.emailVerifiedAt) return;
    await this.db.update(users).set({ emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, id));
    await this.audit.record(admin, 'confirmed email by hand', user.email);
  }

  async setRole(admin: User, id: string, role: 'user' | 'admin'): Promise<void> {
    if (id === admin.id) throw new ConflictException('You cannot change your own role.');
    const user = await this.find(id);
    if (user.role === role) return;
    if (role === 'admin' && user.suspendedAt) throw new ConflictException('Lift the suspension first.');
    await this.db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, id));
    await this.audit.record(admin, role === 'admin' ? 'made admin' : 'removed admin', user.email);
  }

  /** The account and everything in it. There is no undo. */
  async delete(admin: User, id: string): Promise<void> {
    const user = await this.findActionable(admin, id);
    await this.tokens.revokeAll(id);
    await this.db.delete(users).where(eq(users.id, id));
    await this.audit.record(admin, 'deleted account', user.email);
  }
}
