import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, lt, ne } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { adminRoles, adminSessions, admins } from '../db/schema.js';
import type { AdminContext } from './admin-context.js';
import { effectivePermissions } from './permissions.js';

/** An admin session ends after this long without a request... */
export const ADMIN_IDLE_MS = 60 * 60_000;
/** ...and after this long whatever happens, so a stolen token cannot be kept alive forever. */
export const ADMIN_SESSION_MS = 12 * 60 * 60_000;
/** The "last used" time is written at most this often, so reading the dashboard does not write on every request. */
const TOUCH_EVERY_MS = 60_000;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Admin sign-ins. The token is random (32 bytes), shown once, and only its hash is stored. It means nothing outside this table. */
@Injectable()
export class AdminSessionsService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(adminId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + ADMIN_SESSION_MS);
    await this.db.insert(adminSessions).values({ adminId, tokenHash: hashToken(token), expiresAt });
    // Old sessions of this admin are tidied up as a side effect of signing in, so the table stays small.
    await this.db.delete(adminSessions).where(and(eq(adminSessions.adminId, adminId), lt(adminSessions.expiresAt, new Date())));
    return { token, expiresAt };
  }

  /** Who this token belongs to right now, with what they may do, or null when it is unknown, expired, idle, or the admin is suspended. */
  async authenticate(token: string): Promise<AdminContext | null> {
    if (token.length < 20 || token.length > 200) return null;
    const [row] = await this.db
      .select({
        sessionId: adminSessions.id,
        lastUsedAt: adminSessions.lastUsedAt,
        expiresAt: adminSessions.expiresAt,
        id: admins.id,
        email: admins.email,
        name: admins.name,
        isSuper: admins.isSuper,
        hasPassword: admins.passwordHash,
        suspendedAt: admins.suspendedAt,
        extraPermissions: admins.extraPermissions,
        roleName: adminRoles.name,
        rolePermissions: adminRoles.permissions,
      })
      .from(adminSessions)
      .innerJoin(admins, eq(admins.id, adminSessions.adminId))
      .leftJoin(adminRoles, eq(adminRoles.id, admins.roleId))
      .where(eq(adminSessions.tokenHash, hashToken(token)))
      .limit(1);
    if (!row) return null;

    const now = Date.now();
    if (row.expiresAt.getTime() <= now || now - row.lastUsedAt.getTime() > ADMIN_IDLE_MS) {
      await this.revoke(row.sessionId);
      return null;
    }
    if (row.suspendedAt || !row.hasPassword) return null;
    if (now - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
      await this.db.update(adminSessions).set({ lastUsedAt: new Date() }).where(eq(adminSessions.id, row.sessionId));
    }
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      isSuper: row.isSuper,
      roleName: row.roleName,
      permissions: effectivePermissions(row, row.rolePermissions ?? [], row.extraPermissions),
      sessionId: row.sessionId,
    };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.db.delete(adminSessions).where(eq(adminSessions.id, sessionId));
  }

  /** Signs an admin out everywhere, optionally keeping the session they are using now. */
  async revokeAll(adminId: string, except?: string): Promise<void> {
    await this.db.delete(adminSessions).where(and(eq(adminSessions.adminId, adminId), except ? ne(adminSessions.id, except) : undefined));
  }
}
