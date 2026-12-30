import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, countDistinct, desc, eq, gte, ilike, or, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { adminActions } from '../db/schema.js';
import type { ActivityQuery } from './admin.schemas.js';

/**
 * The kinds of thing an admin can do, as LIKE patterns on the action text that is stored (the log keeps plain words, so
 * old entries need no change). Every action written by AuditService.record falls in exactly one kind; admin.e2e-spec checks it.
 */
export const AUDIT_KINDS = {
  account: ['signed in', 'signed out their%', 'changed their%', 'chose a password%'],
  support: ['%ticket #%', 'answered feedback', '%feedback%', '%contact message%'],
  people: ['suspended account', 'lifted suspension', 'scheduled account%', 'cancelled the scheduled%', 'confirmed email%', 'sent a confirmation%', 'signed out everywhere', 'deleted account%'],
  team: ['%admin%', 'sent a new invitation', '% role'],
} as const;
export type AuditKind = keyof typeof AUDIT_KINDS;

const DAY = 24 * 60 * 60 * 1000;
export const AUDIT_RANGES = { today: 1, week: 7, month: 30 } as const;

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

@Injectable()
export class AuditService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async record(admin: { email: string }, action: string, target: string | null = null): Promise<void> {
    await this.db.insert(adminActions).values({ adminEmail: admin.email, action, target });
  }

  async list(query: ActivityQuery) {
    const now = Date.now();
    const filters: (SQL | undefined)[] = [];
    if (query.kind !== 'all') filters.push(or(...AUDIT_KINDS[query.kind].map((pattern) => ilike(adminActions.action, pattern))));
    if (query.admin) filters.push(eq(adminActions.adminEmail, query.admin));
    if (query.range !== 'all') filters.push(gte(adminActions.createdAt, new Date(now - AUDIT_RANGES[query.range] * DAY)));
    if (query.q) {
      const like = `%${escapeLike(query.q)}%`;
      filters.push(or(ilike(adminActions.action, like), ilike(adminActions.target, like), ilike(adminActions.adminEmail, like)));
    }
    const where = and(...filters);
    const [rows, [total], [today], [week], admins] = await Promise.all([
      this.db.select().from(adminActions).where(where).orderBy(desc(adminActions.createdAt)).limit(query.pageSize).offset((query.page - 1) * query.pageSize),
      this.db.select({ n: count() }).from(adminActions).where(where),
      this.db.select({ n: count() }).from(adminActions).where(gte(adminActions.createdAt, new Date(now - DAY))),
      this.db.select({ n: count(), people: countDistinct(adminActions.adminEmail) }).from(adminActions).where(gte(adminActions.createdAt, new Date(now - 7 * DAY))),
      this.db.selectDistinct({ email: adminActions.adminEmail }).from(adminActions).orderBy(adminActions.adminEmail).limit(200),
    ]);
    return {
      actions: rows,
      total: total!.n,
      pageSize: query.pageSize,
      stats: { today: today!.n, week: week!.n, activeAdmins: week!.people },
      admins: admins.map((a) => a.email),
    };
  }
}
