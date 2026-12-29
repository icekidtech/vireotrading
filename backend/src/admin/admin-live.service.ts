import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc, eq, gte } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { activityEvents, users } from '../db/schema.js';

/** How many events one answer holds. */
const LIVE_LIMIT = 40;

/** The live feed: what accounts have just done, newest first. */
@Injectable()
export class AdminLiveService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /**
   * The newest events; with `after`, only those from that moment on (the moment itself included, so two events in the same millisecond
   * are not lost: the page ignores the ones it already has).
   */
  async events(after?: Date) {
    const rows = await this.db
      .select({ id: activityEvents.id, kind: activityEvents.kind, createdAt: activityEvents.createdAt, userId: activityEvents.userId, email: users.email, name: users.name })
      .from(activityEvents)
      .leftJoin(users, eq(users.id, activityEvents.userId))
      .where(after ? gte(activityEvents.createdAt, after) : undefined)
      .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
      .limit(LIVE_LIMIT);
    return { events: rows };
  }
}
