import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { User } from '../users/users.repository.js';

/**
 * Lets admins through. Runs after the global sign-in guard, which leaves the account on the request. The account is
 * loaded on every request, so taking the role away takes effect at once.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<Request & { user?: User | null }>();
    if (user?.role !== 'admin') throw new ForbiddenException('Admins only');
    return true;
  }
}
