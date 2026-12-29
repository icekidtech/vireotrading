import type { Permission } from './permissions.js';

/** The signed-in admin, as the guard loads them on every request. */
export interface AdminContext {
  id: string;
  email: string;
  name: string;
  isSuper: boolean;
  roleName: string | null;
  /** Everything this admin may do, already worked out from their role and their own extras. */
  permissions: Permission[];
  sessionId: string;
}
