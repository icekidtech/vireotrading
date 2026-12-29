import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, count, countDistinct, desc, gte, isNotNull, isNull, max, sql } from 'drizzle-orm';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import { contactMessages, drawings, feedback, indicators, newsItems, refreshTokens, supportMessages, surveyResponses, users } from '../db/schema.js';
import { EmailService } from '../email/email.service.js';
import type { Permission } from './permissions.js';

export const SIGNUP_DAYS = 30;
const DAY_MS = 86_400_000;

@Injectable()
export class AdminStatsService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    private readonly config: ConfigService<Env, true>,
    private readonly email: EmailService,
  ) {}

  /** What is waiting for the team, for the badges in the menu. Only the kinds the caller may read are counted. */
  async waiting(can: (permission: Permission) => boolean) {
    const chats = can('support:read')
      ? (
          await this.db
            .selectDistinctOn([supportMessages.userId], { fromTeam: supportMessages.fromTeam })
            .from(supportMessages)
            .orderBy(asc(supportMessages.userId), desc(supportMessages.createdAt))
        ).filter((m) => !m.fromTeam).length
      : 0;
    const [openFeedback] = can('feedback:read') ? await this.db.select({ n: count() }).from(feedback).where(isNull(feedback.handledAt)) : [{ n: 0 }];
    const [openContacts] = can('contacts:read') ? await this.db.select({ n: count() }).from(contactMessages).where(isNull(contactMessages.handledAt)) : [{ n: 0 }];
    return { chats, feedback: openFeedback!.n, contacts: openContacts!.n };
  }

  async overview() {
    const now = Date.now();
    const weekAgo = new Date(now - 7 * DAY_MS);
    // Whole days in UTC, today included.
    const since = new Date(Math.floor(now / DAY_MS) * DAY_MS - (SIGNUP_DAYS - 1) * DAY_MS);
    const day = sql<string>`to_char(${users.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;

    const [accounts] = await this.db.select({ total: count(), confirmed: count(users.emailVerifiedAt), suspended: count(users.suspendedAt) }).from(users);
    const [active] = await this.db.select({ n: countDistinct(refreshTokens.userId) }).from(refreshTokens).where(gte(refreshTokens.createdAt, weekAgo));
    const [drawn] = await this.db.select({ total: count(), people: countDistinct(drawings.userId) }).from(drawings);
    const [indicatorCount] = await this.db.select({ n: count() }).from(indicators);
    const [openFeedback] = await this.db.select({ n: count() }).from(feedback).where(isNull(feedback.handledAt));
    const [openContacts] = await this.db.select({ n: count() }).from(contactMessages).where(isNull(contactMessages.handledAt));
    const [surveys] = await this.db.select({ n: count() }).from(surveyResponses);
    const lastPerThread = await this.db
      .selectDistinctOn([supportMessages.userId], { fromTeam: supportMessages.fromTeam })
      .from(supportMessages)
      .orderBy(asc(supportMessages.userId), desc(supportMessages.createdAt));
    const signups = await this.db.select({ day, n: count() }).from(users).where(gte(users.createdAt, since)).groupBy(day);
    const counted = new Map(signups.map((row) => [row.day, row.n]));
    const tools = await this.db.select({ kind: drawings.kind, n: count() }).from(drawings).where(isNotNull(drawings.kind)).groupBy(drawings.kind).orderBy(desc(count())).limit(8);

    return {
      accounts: { ...accounts!, activeThisWeek: active!.n },
      drawings: drawn!,
      indicators: indicatorCount!.n,
      waiting: { chats: lastPerThread.filter((m) => !m.fromTeam).length, feedback: openFeedback!.n, contacts: openContacts!.n },
      surveys: surveys!.n,
      signups: Array.from({ length: SIGNUP_DAYS }, (_, i) => {
        const date = new Date(since.getTime() + i * DAY_MS).toISOString().slice(0, 10);
        return { day: date, n: counted.get(date) ?? 0 };
      }),
      tools,
    };
  }

  /** What is working and what is set up. Says whether a key is present, never what it is. */
  async system() {
    const database = await this.db.execute(sql`select 1`).then(() => true, () => false);
    const cache = await this.cache.set('admin:ping', '1', 10).then(async () => (await this.cache.get('admin:ping')) !== null, () => false).catch(() => false);
    const has = (name: keyof Env) => Boolean(this.config.get(name, { infer: true }));
    const news = database ? (await this.db.select({ items: count(), lastFetchedAt: max(newsItems.fetchedAt) }).from(newsItems))[0]! : { items: 0, lastFetchedAt: null };
    return {
      uptimeSeconds: Math.floor(process.uptime()),
      environment: this.config.get('NODE_ENV', { infer: true }),
      database,
      cache,
      email: this.email.isConfigured(),
      ai: { groq: has('GROQ_API_KEY'), openai: has('OPENAI_API_KEY'), anthropic: has('ANTHROPIC_API_KEY') },
      marketData: { alpaca: has('ALPACA_API_KEY_ID'), twelveData: has('TWELVE_DATA_API_KEY'), currents: has('CURRENTS_API_KEY') },
      teamEmails: this.config.get('SUPPORT_TEAM_EMAILS', { infer: true }).length,
      news,
    };
  }
}
