import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { AuthenticationStorage, type RefreshTokenRecord, type RefreshTokenStore } from '@nestjs/authentication';
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { refreshTokens, revokedRefreshFamilies } from '../db/schema.js';

/** Refresh tokens in PostgreSQL, so they survive restarts and are shared by every instance. */
@Injectable()
export class DrizzleRefreshTokenStore implements RefreshTokenStore {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const [row] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.id, id)).limit(1);
    if (!row) return undefined;
    return {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      ...(row.usedAt ? { usedAt: row.usedAt } : {}),
      ...(row.claims ? { claims: row.claims } : {}),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.db.insert(refreshTokens).values({
      id: record.id,
      familyId: record.familyId,
      userId: record.userId,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      familyExpiresAt: record.familyExpiresAt,
      usedAt: record.usedAt ?? null,
      claims: record.claims ?? null,
    });
    await this.removeExpiredFamilies(record.createdAt);
  }

  /** One conditional write: of several concurrent calls, exactly one gets `true`. */
  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const rows = await this.db
      .update(refreshTokens)
      .set({ usedAt: at })
      .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.usedAt)))
      .returning({ id: refreshTokens.id });
    return rows.length === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.db.insert(revokedRefreshFamilies).values({ familyId }).onConflictDoNothing();
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ familyId: revokedRefreshFamilies.familyId })
      .from(revokedRefreshFamilies)
      .where(eq(revokedRefreshFamilies.familyId, familyId))
      .limit(1);
    return row !== undefined;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.db.execute(sql`
      INSERT INTO ${revokedRefreshFamilies} (family_id)
      SELECT DISTINCT family_id FROM ${refreshTokens} WHERE user_id = ${userId}
      ON CONFLICT DO NOTHING
    `);
  }

  /** Keeps the tables bounded: drops families past their absolute lifetime, and revocations with no tokens left. */
  private async removeExpiredFamilies(now: Date): Promise<void> {
    await this.db.delete(refreshTokens).where(lt(refreshTokens.familyExpiresAt, now));
    await this.db.execute(sql`
      DELETE FROM ${revokedRefreshFamilies} r
      WHERE NOT EXISTS (SELECT 1 FROM ${refreshTokens} t WHERE t.family_id = r.family_id)
        AND r.revoked_at < ${now}::timestamptz - interval '1 day'
    `);
  }
}
