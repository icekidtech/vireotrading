import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { PasswordHasher } from '@nestjs/authentication';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { adminInvites, adminRoles, adminSessions, admins } from '../db/schema.js';
import { AppLogger } from '../logging/app-logger.js';
import type { AdminContext } from './admin-context.js';
import { AdminSessionsService, hashToken } from './admin-sessions.service.js';
import { AuditService } from './audit.service.js';
import { effectivePermissions } from './permissions.js';

/** Wrong passwords in a row that lock an account for a while. */
export const MAX_FAILED_SIGN_INS = 3;
export const LOCK_MS = 15 * 60_000;

/** What the dashboard is told about the signed-in admin. */
export const describeAdmin = (admin: AdminContext) => ({ id: admin.id, email: admin.email, name: admin.name, isSuper: admin.isSuper, roleName: admin.roleName, permissions: admin.permissions });

const INVALID = 'Invalid email or password';

@Injectable()
export class AdminAuthService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly hasher: PasswordHasher,
    private readonly sessions: AdminSessionsService,
    private readonly audit: AuditService,
    private readonly logger: AppLogger,
  ) {}

  async login(email: string, password: string) {
    const [row] = await this.db
      .select({
        id: admins.id,
        email: admins.email,
        name: admins.name,
        isSuper: admins.isSuper,
        passwordHash: admins.passwordHash,
        suspendedAt: admins.suspendedAt,
        lockedUntil: admins.lockedUntil,
        extraPermissions: admins.extraPermissions,
        roleName: adminRoles.name,
        rolePermissions: adminRoles.permissions,
      })
      .from(admins)
      .leftJoin(adminRoles, eq(adminRoles.id, admins.roleId))
      .where(eq(admins.email, email))
      .limit(1);

    const locked = Boolean(row?.lockedUntil && row.lockedUntil.getTime() > Date.now());
    // A password is always checked (against a dummy when there is nothing to check), so how long this takes reveals nothing.
    // A locked account answers exactly like a wrong password, so the lock cannot be used to find out which emails are admins.
    const valid = await this.hasher.verify(password, locked ? undefined : (row?.passwordHash ?? undefined));
    if (!valid || !row) {
      if (row && !locked) await this.recordFailure(row.id);
      this.logger.security('warn', 'admin_login_failed', { reason: !row ? 'unknown_account' : locked ? 'locked' : 'wrong_password' });
      throw new UnauthorizedException(INVALID);
    }
    if (row.suspendedAt) {
      this.logger.security('warn', 'admin_login_refused_suspended', { adminId: row.id });
      throw new ForbiddenException('This account is suspended.');
    }

    await this.db.update(admins).set({ failedSignIns: 0, lockedUntil: null, lastSignInAt: new Date() }).where(eq(admins.id, row.id));
    const session = await this.sessions.create(row.id);
    this.logger.security('log', 'admin_login', { adminId: row.id });
    await this.audit.record(row, 'signed in');
    const admin: AdminContext = {
      id: row.id,
      email: row.email,
      name: row.name,
      isSuper: row.isSuper,
      roleName: row.roleName,
      permissions: effectivePermissions(row, row.rolePermissions ?? [], row.extraPermissions),
      sessionId: '',
    };
    return { token: session.token, expiresAt: session.expiresAt, admin: describeAdmin(admin) };
  }

  /** Counted in one statement, so two wrong guesses at the same moment are both counted. */
  private async recordFailure(adminId: string): Promise<void> {
    await this.db
      .update(admins)
      .set({
        failedSignIns: sql`${admins.failedSignIns} + 1`,
        lockedUntil: sql`case when ${admins.failedSignIns} + 1 >= ${MAX_FAILED_SIGN_INS} then now() + ${`${LOCK_MS / 1000} seconds`}::interval else ${admins.lockedUntil} end`,
      })
      .where(eq(admins.id, adminId));
  }

  async logout(admin: AdminContext): Promise<void> {
    await this.sessions.revoke(admin.sessionId);
    this.logger.security('log', 'admin_logout', { adminId: admin.id });
  }

  /** Chooses a first password (or a new one, after the super admin sent a fresh link). The link works once. */
  async acceptInvite(token: string, password: string): Promise<void> {
    const passwordHash = await this.hasher.hash(password);
    const now = new Date();
    const adminId = await this.db.transaction(async (tx) => {
      // Claimed in one statement: of two people using the link at the same moment, only one gets it.
      const [claimed] = await tx
        .update(adminInvites)
        .set({ usedAt: now })
        .where(and(eq(adminInvites.tokenHash, hashToken(token)), isNull(adminInvites.usedAt), gt(adminInvites.expiresAt, now)))
        .returning({ adminId: adminInvites.adminId });
      if (!claimed) return null;
      await tx.update(admins).set({ passwordHash, failedSignIns: 0, lockedUntil: null, updatedAt: now }).where(eq(admins.id, claimed.adminId));
      await tx.delete(adminSessions).where(eq(adminSessions.adminId, claimed.adminId));
      await tx.delete(adminInvites).where(and(eq(adminInvites.adminId, claimed.adminId), isNull(adminInvites.usedAt)));
      return claimed.adminId;
    });
    if (!adminId) throw new BadRequestException('This link is no longer valid. Ask the super admin to send a new one.');
    this.logger.security('log', 'admin_invite_accepted', { adminId });
    const [admin] = await this.db.select({ email: admins.email }).from(admins).where(eq(admins.id, adminId)).limit(1);
    if (admin) await this.audit.record(admin, 'chose a password from an invitation');
  }

  async changePassword(admin: AdminContext, currentPassword: string, newPassword: string): Promise<void> {
    const [row] = await this.db.select({ passwordHash: admins.passwordHash, lockedUntil: admins.lockedUntil }).from(admins).where(eq(admins.id, admin.id)).limit(1);
    const locked = Boolean(row?.lockedUntil && row.lockedUntil.getTime() > Date.now());
    const valid = await this.hasher.verify(currentPassword, locked ? undefined : (row?.passwordHash ?? undefined));
    if (!valid) {
      if (!locked) await this.recordFailure(admin.id);
      this.logger.security('warn', 'admin_password_change_failed', { adminId: admin.id });
      throw new BadRequestException('The current password is not right.');
    }
    await this.db.update(admins).set({ passwordHash: await this.hasher.hash(newPassword), failedSignIns: 0, updatedAt: new Date() }).where(eq(admins.id, admin.id));
    // Every other browser is signed out; this one stays.
    await this.sessions.revokeAll(admin.id, admin.sessionId);
    this.logger.security('log', 'admin_password_changed', { adminId: admin.id });
    await this.audit.record(admin, 'changed their password');
  }
}
