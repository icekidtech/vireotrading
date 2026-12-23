import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { AuthenticationStorage, type SessionRecord, type SessionStore } from '@nestjs/authentication';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { authSessions } from '../db/schema.js';

type Row = typeof authSessions.$inferSelect;

function toRecord(row: Row): SessionRecord {
  return {
    id: row.id,
    userId: row.userId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    lastActiveAt: row.lastActiveAt,
    ...(row.mfa ? { mfa: row.mfa as SessionRecord['mfa'] } : {}),
    ...(row.metadata ? { metadata: row.metadata } : {}),
    ...(row.extra ? { extra: row.extra as SessionRecord['extra'] } : {}),
  };
}

/** Sessions in PostgreSQL, shared by every instance and kept across restarts. */
@Injectable()
export class DrizzleSessionStore implements SessionStore {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this });
  }

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const [row] = await this.db.select().from(authSessions).where(eq(authSessions.id, id)).limit(1);
    return row ? toRecord(row) : undefined;
  }

  async createSession(record: SessionRecord): Promise<void> {
    await this.db.insert(authSessions).values({
      id: record.id,
      userId: record.userId,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      lastActiveAt: record.lastActiveAt,
      mfa: record.mfa ?? null,
      metadata: record.metadata ?? null,
      extra: record.extra ?? null,
    });
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    await this.db.update(authSessions).set({ lastActiveAt }).where(eq(authSessions.id, id));
  }

  async deleteSession(id: string): Promise<boolean> {
    const rows = await this.db.delete(authSessions).where(eq(authSessions.id, id)).returning({ id: authSessions.id });
    return rows.length > 0;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows = await this.db.select().from(authSessions).where(eq(authSessions.userId, userId));
    return rows.map(toRecord);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.db.delete(authSessions).where(eq(authSessions.userId, userId));
  }
}
