import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ANY_ADMIN_KEY, PERMISSION_KEY, SUPER_ONLY_KEY } from './admin-access.js';
import type { AdminContext } from './admin-context.js';
import { AdminSessionsService } from './admin-sessions.service.js';
import type { Permission } from './permissions.js';

/**
 * The only way into the admin routes. These routes are outside the product's sign-in (they are marked public there): an admin
 * proves who they are with an admin session, which no product token can imitate, and then the route's own rule is checked.
 * Everything is read from the database on each request, so suspending an admin or changing their permissions works at once.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly sessions: AdminSessionsService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { admin?: AdminContext }>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const admin = token ? await this.sessions.authenticate(token) : null;
    if (!admin) throw new UnauthorizedException();
    request.admin = admin;

    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(SUPER_ONLY_KEY, targets)) {
      if (!admin.isSuper) throw new ForbiddenException('Only the super admin can do this');
      return true;
    }
    if (this.reflector.getAllAndOverride<boolean>(ANY_ADMIN_KEY, targets)) return true;
    const needed = this.reflector.getAllAndOverride<Permission | undefined>(PERMISSION_KEY, targets);
    if (needed && admin.permissions.includes(needed)) return true;
    // No rule on the route is a refusal too.
    throw new ForbiddenException('You are not allowed to do this');
  }
}
