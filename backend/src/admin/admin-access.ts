import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AdminContext } from './admin-context.js';
import type { Permission } from './permissions.js';

export const PERMISSION_KEY = 'admin:permission';
export const SUPER_ONLY_KEY = 'admin:super-only';
export const ANY_ADMIN_KEY = 'admin:any';

/** The route needs this permission. A route with no rule at all is refused: forgetting one never opens anything. */
export const RequirePermission = (permission: Permission) => SetMetadata(PERMISSION_KEY, permission);
/** Only the super admin, for managing the other admins and roles. Cannot be handed out as a permission. */
export const SuperOnly = () => SetMetadata(SUPER_ONLY_KEY, true);
/** Any signed-in admin, whatever they are allowed to do (their own profile, signing out). */
export const AnyAdmin = () => SetMetadata(ANY_ADMIN_KEY, true);

export const CurrentAdmin = createParamDecorator((_data: unknown, context: ExecutionContext): AdminContext => {
  return context.switchToHttp().getRequest<Request & { admin: AdminContext }>().admin;
});
