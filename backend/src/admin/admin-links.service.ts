import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { adminInvites } from '../db/schema.js';
import { hashToken } from './admin-sessions.service.js';

/** The single-use links that let an admin choose a password: the first one (an invitation) or a new one (a reset). Only a hash is kept. */
@Injectable()
export class AdminLinksService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /** A fresh link that works once for `ttlMs`, replacing any unused older ones. Returns the token for the email. */
  async issue(adminId: string, ttlMs: number): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.delete(adminInvites).where(and(eq(adminInvites.adminId, adminId), isNull(adminInvites.usedAt)));
    await this.db.insert(adminInvites).values({ adminId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs) });
    return token;
  }

  /** Whether a link was made for this admin in the last `withinMs`, so a reset cannot be asked for again and again. */
  async issuedRecently(adminId: string, withinMs: number): Promise<boolean> {
    const [latest] = await this.db
      .select({ at: adminInvites.createdAt })
      .from(adminInvites)
      .where(and(eq(adminInvites.adminId, adminId), gt(adminInvites.createdAt, new Date(Date.now() - withinMs))))
      .orderBy(desc(adminInvites.createdAt))
      .limit(1);
    return Boolean(latest);
  }
}
