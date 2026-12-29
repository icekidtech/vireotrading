import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { count, desc, gte, isNotNull, max, sql } from 'drizzle-orm';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import { drawings, newsItems, users } from '../db/schema.js';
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

  /** Answers shared by everyone asking within a few seconds, and by the requests that arrive together. Kept per running copy. */
  private readonly memo = new Map<string, { at: number; value: Promise<unknown> }>();

  private remember<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const found = this.memo.get(key);
    if (found && Date.now() - found.at < ttlMs) return found.value as Promise<T>;
    const value = load();
    this.memo.set(key, { at: Date.now(), value });
    // A failed load is not kept.
    value.catch(() => this.memo.delete(key));
    return value;
  }

  /** Called after something the numbers count changes (a reply, a message marked handled), so this copy shows it at once. */
  forget(): void {
    this.memo.clear();
  }

  /** Every figure that is a single number, in one trip to the database instead of eleven. */
  private counts() {
    return this.remember('counts', 10_000, async () => {
      const weekAgo = new Date(Date.now() - 7 * DAY_MS).toISOString();
      const { rows } = await this.db.execute<Record<string, number>>(sql`select
        (select count(*)::int from users) as accounts_total,
        (select count(email_verified_at)::int from users) as accounts_confirmed,
        (select count(suspended_at)::int from users) as accounts_suspended,
        (select count(*)::int from users where last_seen_at >= now() - interval '5 minutes') as online_now,
        (select count(distinct user_id)::int from refresh_tokens where created_at >= ${weekAgo}::timestamptz) as active_this_week,
        (select count(*)::int from drawings) as drawings_total,
        (select count(distinct user_id)::int from drawings) as drawing_people,
        (select count(*)::int from indicators) as indicators,
        (select count(*)::int from feedback where handled_at is null) as open_feedback,
        (select count(*)::int from contact_messages where handled_at is null) as open_contacts,
        (select count(*)::int from survey_responses) as surveys,
        -- Conversations whose last message is from the trader.
        (select count(*)::int from (select distinct on (user_id) user_id, from_team, created_at from support_messages order by user_id, created_at desc) as last
           left join support_threads t on t.user_id = last.user_id
           where not last.from_team and (t.resolved_at is null or t.resolved_at < last.created_at)) as chats`);
      const row = rows[0]!;
      const n = (name: string) => Number(row[name]);
      return {
        accountsTotal: n('accounts_total'),
        accountsConfirmed: n('accounts_confirmed'),
        accountsSuspended: n('accounts_suspended'),
        onlineNow: n('online_now'),
        activeThisWeek: n('active_this_week'),
        drawingsTotal: n('drawings_total'),
        drawingPeople: n('drawing_people'),
        indicators: n('indicators'),
        openFeedback: n('open_feedback'),
        openContacts: n('open_contacts'),
        surveys: n('surveys'),
        chats: n('chats'),
      };
    });
  }

  /** What is waiting for the team, for the badges in the menu. Only the kinds the caller may read are counted. */
  async waiting(can: (permission: Permission) => boolean) {
    const c = await this.counts();
    return { chats: can('support:read') ? c.chats : 0, feedback: can('feedback:read') ? c.openFeedback : 0, contacts: can('contacts:read') ? c.openContacts : 0 };
  }

  /** The two lists behind the charts: slower to change, so kept a little longer. */
  private charts() {
    return this.remember('charts', 60_000, async () => {
      const now = Date.now();
      // Whole days in UTC, today included.
      const since = new Date(Math.floor(now / DAY_MS) * DAY_MS - (SIGNUP_DAYS - 1) * DAY_MS);
      const day = sql<string>`to_char(${users.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
      const [signups, tools] = await Promise.all([
        this.db.select({ day, n: count() }).from(users).where(gte(users.createdAt, since)).groupBy(day),
        this.db.select({ kind: drawings.kind, n: count() }).from(drawings).where(isNotNull(drawings.kind)).groupBy(drawings.kind).orderBy(desc(count())).limit(8),
      ]);
      const counted = new Map(signups.map((row) => [row.day, row.n]));
      return {
        signups: Array.from({ length: SIGNUP_DAYS }, (_, i) => {
          const date = new Date(since.getTime() + i * DAY_MS).toISOString().slice(0, 10);
          return { day: date, n: counted.get(date) ?? 0 };
        }),
        tools,
      };
    });
  }

  async overview() {
    const [c, charts] = await Promise.all([this.counts(), this.charts()]);
    return {
      accounts: { total: c.accountsTotal, confirmed: c.accountsConfirmed, suspended: c.accountsSuspended, onlineNow: c.onlineNow, activeThisWeek: c.activeThisWeek },
      drawings: { total: c.drawingsTotal, people: c.drawingPeople },
      indicators: c.indicators,
      waiting: { chats: c.chats, feedback: c.openFeedback, contacts: c.openContacts },
      surveys: c.surveys,
      ...charts,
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
