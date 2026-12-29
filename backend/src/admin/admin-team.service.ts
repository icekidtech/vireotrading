import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import type { Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import { adminInvites, adminRoles, admins } from '../db/schema.js';
import { EmailService } from '../email/email.service.js';
import { describeDuration } from '../email/templates.js';
import type { AdminContext } from './admin-context.js';
import { AdminSessionsService, hashToken } from './admin-sessions.service.js';
import type { CreateAdminBody, RoleBody, UpdateAdminBody } from './admin.schemas.js';
import { AuditService } from './audit.service.js';
import { effectivePermissions, isPermission, normalizePermissions, PERMISSIONS, type Permission } from './permissions.js';

/** How long an invitation link works. */
export const INVITE_MS = 48 * 60 * 60_000;

/** Managing the other admins, and the roles they are given. Every method here is for the super admin only (the controller says so). */
@Injectable()
export class AdminTeamService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly sessions: AdminSessionsService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** A list the caller typed, checked: an unknown permission is an error, not silently dropped. */
  private clean(list: readonly string[]): Permission[] {
    const unknown = list.filter((value) => !isPermission(value));
    if (unknown.length) throw new BadRequestException(`Unknown permission: ${unknown[0]}`);
    return normalizePermissions(list);
  }

  async list() {
    const rows = await this.db
      .select({
        id: admins.id,
        email: admins.email,
        name: admins.name,
        isSuper: admins.isSuper,
        passwordHash: admins.passwordHash,
        suspendedAt: admins.suspendedAt,
        lastSignInAt: admins.lastSignInAt,
        createdAt: admins.createdAt,
        roleId: admins.roleId,
        roleName: adminRoles.name,
        rolePermissions: adminRoles.permissions,
        extraPermissions: admins.extraPermissions,
      })
      .from(admins)
      .leftJoin(adminRoles, eq(adminRoles.id, admins.roleId))
      .orderBy(desc(admins.isSuper), admins.createdAt);
    return {
      admins: rows.map(({ passwordHash, rolePermissions, ...admin }) => ({
        ...admin,
        status: admin.suspendedAt ? 'suspended' : passwordHash ? 'active' : 'invited',
        permissions: effectivePermissions(admin, rolePermissions ?? [], admin.extraPermissions),
      })),
    };
  }

  async roles() {
    const rows = await this.db.select().from(adminRoles).orderBy(adminRoles.name);
    const members = await this.db.select({ roleId: admins.roleId, n: count() }).from(admins).groupBy(admins.roleId);
    const used = new Map(members.map((row) => [row.roleId, row.n]));
    return {
      roles: rows.map((role) => ({ id: role.id, name: role.name, permissions: role.permissions, members: used.get(role.id) ?? 0 })),
      permissions: Object.entries(PERMISSIONS).map(([id, description]) => ({ id, description })),
    };
  }

  async createRole(actor: AdminContext, body: RoleBody) {
    const permissions = this.clean(body.permissions);
    let id: string | undefined;
    try {
      // The unique index on the lower-cased name is the guard: a clash is a conflict, and two people at once cannot both win.
      [{ id }] = await this.db.insert(adminRoles).values({ name: body.name, permissions }).returning({ id: adminRoles.id }) as [{ id: string }];
    } catch {
      throw new ConflictException('A role with this name already exists.');
    }
    await this.audit.record(actor, 'created role', body.name);
    return { id };
  }

  async updateRole(actor: AdminContext, id: string, body: RoleBody): Promise<void> {
    const permissions = this.clean(body.permissions);
    const [role] = await this.db.select({ name: adminRoles.name }).from(adminRoles).where(eq(adminRoles.id, id)).limit(1);
    if (!role) throw new NotFoundException('No such role');
    try {
      await this.db.update(adminRoles).set({ name: body.name, permissions, updatedAt: new Date() }).where(eq(adminRoles.id, id));
    } catch {
      throw new ConflictException('A role with this name already exists.');
    }
    await this.audit.record(actor, 'changed role', body.name);
  }

  async deleteRole(actor: AdminContext, id: string): Promise<void> {
    const [role] = await this.db.select({ name: adminRoles.name }).from(adminRoles).where(eq(adminRoles.id, id)).limit(1);
    if (!role) throw new NotFoundException('No such role');
    const [inUse] = await this.db.select({ n: count() }).from(admins).where(eq(admins.roleId, id));
    if (inUse!.n > 0) throw new ConflictException('Some admins still have this role. Give them another role first.');
    await this.db.delete(adminRoles).where(eq(adminRoles.id, id));
    await this.audit.record(actor, 'deleted role', role.name);
  }

  private async existingRole(roleId: string | null | undefined) {
    if (!roleId) return null;
    const [role] = await this.db.select({ id: adminRoles.id }).from(adminRoles).where(eq(adminRoles.id, roleId)).limit(1);
    if (!role) throw new BadRequestException('No such role');
    return role.id;
  }

  /** Invitations cannot be sent without a working email setup and the dashboard's address: better to say so than to create an admin nobody can reach. */
  private inviteReady(): string {
    const base = this.config.get('ADMIN_URL', { infer: true });
    if (!base || !this.email.isConfigured()) throw new ServiceUnavailableException('Invitations are not set up: the server needs ADMIN_URL and working email.');
    return base;
  }

  /** A fresh single-use link, replacing any unused older ones. Returns the token that goes in the email (it is stored only as a hash). */
  private async issueInvite(adminId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.delete(adminInvites).where(and(eq(adminInvites.adminId, adminId), isNull(adminInvites.usedAt)));
    await this.db.insert(adminInvites).values({ adminId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_MS) });
    return token;
  }

  private async sendInvite(base: string, admin: { id: string; email: string; name: string }): Promise<void> {
    const token = await this.issueInvite(admin.id);
    await this.email.send('admin-invite', admin.email, { name: admin.name, url: `${base}/accept-invite?token=${token}`, expiresIn: describeDuration(INVITE_MS) });
  }

  async create(actor: AdminContext, body: CreateAdminBody) {
    const base = this.inviteReady();
    const roleId = await this.existingRole(body.roleId);
    const extraPermissions = this.clean(body.permissions);
    const [taken] = await this.db.select({ id: admins.id }).from(admins).where(eq(admins.email, body.email)).limit(1);
    if (taken) throw new ConflictException('There is already an admin with this email.');
    // isSuper is never taken from the request: this route can only make ordinary admins.
    const [created] = await this.db.insert(admins).values({ email: body.email, name: body.name, roleId, extraPermissions, isSuper: false }).returning({ id: admins.id, email: admins.email, name: admins.name });
    try {
      await this.sendInvite(base, created!);
    } catch {
      // Nobody was told about this account, so it does not stay.
      await this.db.delete(admins).where(eq(admins.id, created!.id));
      throw new ServiceUnavailableException('The invitation email could not be sent. Try again in a moment.');
    }
    await this.audit.record(actor, 'invited admin', body.email);
    return { id: created!.id };
  }

  /** The super admin's own account, and other super admins, are made and changed only with the script. */
  private async manageable(actor: AdminContext, id: string) {
    const [admin] = await this.db.select({ id: admins.id, email: admins.email, name: admins.name, isSuper: admins.isSuper, suspendedAt: admins.suspendedAt }).from(admins).where(eq(admins.id, id)).limit(1);
    if (!admin) throw new NotFoundException('No such admin');
    if (admin.isSuper || admin.id === actor.id) throw new ConflictException('A super admin can only be changed with the script on a trusted computer.');
    return admin;
  }

  async update(actor: AdminContext, id: string, body: UpdateAdminBody): Promise<void> {
    const admin = await this.manageable(actor, id);
    const changes: Partial<typeof admins.$inferInsert> = { updatedAt: new Date() };
    if (body.name !== undefined) changes.name = body.name;
    if (body.roleId !== undefined) changes.roleId = await this.existingRole(body.roleId);
    if (body.permissions !== undefined) changes.extraPermissions = this.clean(body.permissions);
    await this.db.update(admins).set(changes).where(eq(admins.id, id));
    await this.audit.record(actor, 'changed admin access', admin.email);
  }

  async suspend(actor: AdminContext, id: string): Promise<void> {
    const admin = await this.manageable(actor, id);
    await this.db.update(admins).set({ suspendedAt: new Date(), updatedAt: new Date() }).where(eq(admins.id, id));
    await this.sessions.revokeAll(id);
    await this.audit.record(actor, 'suspended admin', admin.email);
  }

  async unsuspend(actor: AdminContext, id: string): Promise<void> {
    const admin = await this.manageable(actor, id);
    await this.db.update(admins).set({ suspendedAt: null, updatedAt: new Date() }).where(eq(admins.id, id));
    await this.audit.record(actor, 'lifted admin suspension', admin.email);
  }

  /** A new link, for someone who never used theirs or has lost their password. Their password only changes when they use it. */
  async resendInvite(actor: AdminContext, id: string): Promise<void> {
    const base = this.inviteReady();
    const admin = await this.manageable(actor, id);
    try {
      await this.sendInvite(base, admin);
    } catch {
      throw new ServiceUnavailableException('The invitation email could not be sent. Try again in a moment.');
    }
    await this.audit.record(actor, 'sent a new invitation', admin.email);
  }

  async remove(actor: AdminContext, id: string): Promise<void> {
    const admin = await this.manageable(actor, id);
    await this.db.delete(admins).where(eq(admins.id, id));
    await this.audit.record(actor, 'deleted admin', admin.email);
  }
}
