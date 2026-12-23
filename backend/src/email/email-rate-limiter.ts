import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { emailRequests } from '../db/schema.js';

export type EmailKind = 'verify-email';

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/** How many confirmation emails one user can request. Fixed in code on purpose: it is a product rule, not a setting. */
export const VERIFY_EMAIL_LIMITS = { perHour: 3, perDay: 10 } as const;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Limits how many emails one user can ask us to send, per hour and per day. Counted in the database,
 * so it holds across restarts and across several server instances, and a lock per user keeps two
 * simultaneous requests from both slipping under the limit.
 */
@Injectable()
export class EmailRateLimiter {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /** Records a request if the user is under both limits; otherwise says how long to wait. */
  async consume(userId: string, kind: EmailKind): Promise<RateLimitResult> {
    const { perHour, perDay } = VERIFY_EMAIL_LIMITS;

    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${kind}:${userId}`}))`);

      const { rows } = await tx.execute<{ created_at: Date; now: Date }>(sql`
        SELECT created_at, now() AS now FROM ${emailRequests}
        WHERE user_id = ${userId} AND kind = ${kind} AND created_at > now() - interval '1 day'
        ORDER BY created_at ASC
      `);
      const now = rows[0] ? new Date(rows[0].now).getTime() : Date.now();
      const times = rows.map((row) => new Date(row.created_at).getTime());

      const inHour = times.filter((t) => now - t < HOUR_MS);
      const waits: number[] = [];
      if (inHour.length >= perHour) waits.push(inHour[inHour.length - perHour]! + HOUR_MS - now);
      if (times.length >= perDay) waits.push(times[times.length - perDay]! + DAY_MS - now);
      if (waits.length > 0) return { allowed: false as const, retryAfterSeconds: Math.max(Math.ceil(Math.max(...waits) / 1000), 1) };

      await tx.insert(emailRequests).values({ userId, kind });
      // Keep the table small: nothing older than two days matters.
      await tx.execute(sql`DELETE FROM ${emailRequests} WHERE user_id = ${userId} AND created_at < now() - interval '2 days'`);
      return { allowed: true as const };
    });
  }
}

/** "5 minutes", "2 hours": how long until a limit lifts, for the message shown to the user. */
export function describeWait(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return minutes <= 1 ? 'a minute' : `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? 'an hour' : `${hours} hours`;
}
