/**
 * Everything an admin can be allowed to do. Each area has a "read" (see it) and, where there is something to change, a "write"
 * (change it); a few dangerous actions have a permission of their own. A write always includes its read.
 *
 * Managing the admins themselves (inviting, roles, permissions, suspending) is not on this list on purpose: it belongs to the super
 * admin alone and cannot be handed out.
 */
export const PERMISSIONS = {
  'overview:read': 'See the overview numbers',
  'users:read': 'See accounts and their details',
  'users:write': 'Suspend, sign out and confirm the email of accounts',
  'users:delete': 'Schedule accounts for deletion (and cancel it)',
  'support:read': 'Read the support chat',
  'support:write': 'Reply in the support chat',
  'feedback:read': 'Read feedback',
  'feedback:write': 'Mark feedback as handled',
  'contacts:read': 'Read contact form messages',
  'contacts:write': 'Mark contact messages as handled',
  'survey:read': 'See survey results and download them',
  'activity:read': 'See the live feed of what accounts are doing',
  'system:read': 'See system health',
  'audit:read': 'See the log of what admins did',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** Having the write permission means being able to read the same area. */
const IMPLIED: Partial<Record<Permission, Permission>> = {
  'users:write': 'users:read',
  'users:delete': 'users:read',
  'support:write': 'support:read',
  'feedback:write': 'feedback:read',
  'contacts:write': 'contacts:read',
};

export const isPermission = (value: string): value is Permission => Object.hasOwn(PERMISSIONS, value);

/** A clean list: only known permissions, the read that each write needs added, no repeats, in a fixed order. */
export function normalizePermissions(given: readonly string[]): Permission[] {
  const wanted = new Set<Permission>();
  for (const value of given) {
    if (!isPermission(value)) continue;
    wanted.add(value);
    const implied = IMPLIED[value];
    if (implied) wanted.add(implied);
  }
  return ALL_PERMISSIONS.filter((permission) => wanted.has(permission));
}

/** What an admin can do: everything for the super admin, otherwise their role's permissions and their own extras together. */
export function effectivePermissions(admin: { isSuper: boolean }, rolePermissions: readonly string[], extraPermissions: readonly string[]): Permission[] {
  return admin.isSuper ? [...ALL_PERMISSIONS] : normalizePermissions([...rolePermissions, ...extraPermissions]);
}
