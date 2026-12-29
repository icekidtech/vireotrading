import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { TokenService } from '@nestjs/authentication';
import { and, eq, isNotNull, lte } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { adminActions, users } from '../db/schema.js';
import { AppLogger } from '../logging/app-logger.js';
import { onFunctionHost } from '../runtime.js';

/** How long an account waits after deletion is scheduled, in case it was a mistake. */
export const DELETION_GRACE_DAYS = 30;
export const DELETION_GRACE_MS = DELETION_GRACE_DAYS * 86_400_000;

const CHECK_EVERY_MS = 60 * 60_000;
/** The most accounts one pass removes, so a backlog is worked through over a few passes and never holds the database. */
const BATCH = 100;

/**
 * Deletes, for good, the accounts whose time is up. The account has been closed since deletion was scheduled (it could not sign in), so
 * this only removes what is left. On a server that stays running a timer does it every hour; on Vercel there is no timer, so the
 * scheduled call to /maintenance/run does it (and an admin opening the users list nudges it as well).
 */
@Injectable()
export class AccountDeletionService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastNudge = 0;

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly tokens: TokenService,
    private readonly logger: AppLogger,
  ) {}

  onApplicationBootstrap() {
    if (onFunctionHost()) return;
    void this.purgeDue();
    this.timer = setInterval(() => void this.purgeDue(), CHECK_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Deletes every account that is due. Returns how many went. Never throws: a failure is logged and tried again next time. */
  async purgeDue(): Promise<number> {
    let removed = 0;
    try {
      const due = await this.db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(and(isNotNull(users.deleteAfter), lte(users.deleteAfter, new Date())))
        .limit(BATCH);
      for (const account of due) {
        await this.tokens.revokeAll(account.id);
        await this.db.delete(users).where(and(isNotNull(users.deleteAfter), lte(users.deleteAfter, new Date()), eq(users.id, account.id)));
        await this.db.insert(adminActions).values({ adminEmail: 'system', action: `deleted account after the ${DELETION_GRACE_DAYS}-day wait`, target: account.email });
        removed++;
      }
    } catch (error) {
      this.logger.error(`Deleting accounts that are due failed: ${error instanceof Error ? error.name : 'error'}`);
    }
    if (removed) this.logger.log(`Deleted ${removed} account${removed === 1 ? '' : 's'} whose ${DELETION_GRACE_DAYS} days were up`);
    return removed;
  }

  /** For a place that is visited often (the users list): checks at most once in ten minutes, in the background. */
  nudge(): void {
    if (Date.now() - this.lastNudge < 10 * 60_000) return;
    this.lastNudge = Date.now();
    void this.purgeDue();
  }
}
