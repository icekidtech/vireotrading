import { Inject, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { lt } from 'drizzle-orm';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Database } from '../db/database.js';
import { activityEvents } from '../db/schema.js';
import { AppLogger } from '../logging/app-logger.js';

/** What can show up in the live feed. The dashboard turns each into words. */
export const ACTIVITY_KINDS = ['signed_up', 'signed_in', 'changed_password', 'reset_password', 'confirmed_email', 'deleted_account', 'opened_ticket', 'sent_chat', 'sent_feedback', 'sent_contact', 'took_survey'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** Events are kept this long. */
export const ACTIVITY_KEEP_DAYS = 30;

/**
 * Notes what accounts do, for the admin dashboard's live feed. Only the kind of thing and who did it: no content, no addresses. It never
 * fails the request it is part of: if the note cannot be written, that is logged and the person's action goes ahead.
 */
@Injectable()
export class ActivityService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    private readonly logger: AppLogger,
  ) {}

  /** Returns a promise that never rejects, so a caller can leave it running after the answer (see finishAfterResponse). */
  async record(kind: ActivityKind, userId: string | null): Promise<void> {
    try {
      await this.db.insert(activityEvents).values({ kind, userId });
      await this.purgeOldSometimes();
    } catch (error) {
      this.logger.warn(`Could not note "${kind}" for the activity feed: ${error instanceof Error ? error.name : 'error'}`);
    }
  }

  /** About once an hour, on whichever copy is recording: removes what is past its time. */
  private async purgeOldSometimes(): Promise<void> {
    const turn = await this.cache.increment('activity:purge', 3600);
    // 1 is the first caller this hour. 0 means the cache is down, so a one-in-a-hundred chance stands in for it.
    if (turn !== 1 && !(turn === 0 && Math.random() < 0.01)) return;
    await this.db.delete(activityEvents).where(lt(activityEvents.createdAt, new Date(Date.now() - ACTIVITY_KEEP_DAYS * 86_400_000)));
  }
}
