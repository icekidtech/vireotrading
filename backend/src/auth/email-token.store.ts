import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  AuthenticationStorage,
  type EmailTokenPurpose,
  type EmailTokenRecord,
  type EmailTokenStore,
} from '@nestjs/authentication';
import { and, eq, lte, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { emailTokens } from '../db/schema.js';

/** Most unspent links of one kind a user can have at once. Older ones are dropped, so the table stays bounded. */
const MAX_PENDING_PER_USER_AND_PURPOSE = 5;

/** Mailed links (verify email, reset password) in PostgreSQL. Only a hash of each token is stored. */
@Injectable()
export class DrizzleEmailTokenStore implements EmailTokenStore {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ emailTokens: this });
  }

  async saveEmailToken(record: EmailTokenRecord): Promise<void> {
    await this.db.insert(emailTokens).values({
      id: record.id,
      purpose: record.purpose,
      userId: record.userId,
      email: record.email,
      fingerprint: record.fingerprint ?? null,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
    });

    // Keep the table bounded: drop expired links, and all but the newest few of this user's.
    await this.db.delete(emailTokens).where(lte(emailTokens.expiresAt, record.createdAt));
    await this.db.execute(sql`
      DELETE FROM ${emailTokens}
      WHERE user_id = ${record.userId} AND purpose = ${record.purpose}
        AND id NOT IN (
          SELECT id FROM ${emailTokens}
          WHERE user_id = ${record.userId} AND purpose = ${record.purpose}
          ORDER BY created_at DESC
          LIMIT ${MAX_PENDING_PER_USER_AND_PURPOSE}
        )
    `);
  }

  /** One atomic delete-and-return: a link works once, however many requests present it at the same time. */
  async consumeEmailToken(id: string, purpose: EmailTokenPurpose): Promise<EmailTokenRecord | undefined> {
    const [row] = await this.db
      .delete(emailTokens)
      .where(and(eq(emailTokens.id, id), eq(emailTokens.purpose, purpose)))
      .returning();
    if (!row) return undefined;
    return {
      id: row.id,
      purpose: row.purpose,
      userId: row.userId,
      email: row.email,
      ...(row.fingerprint ? { fingerprint: row.fingerprint } : {}),
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  async deleteUserEmailTokens(userId: string, purpose: EmailTokenPurpose): Promise<void> {
    await this.db.delete(emailTokens).where(and(eq(emailTokens.userId, userId), eq(emailTokens.purpose, purpose)));
  }
}
