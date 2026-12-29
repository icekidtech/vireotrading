import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, effectivePermissions, isPermission, normalizePermissions } from './permissions.js';

describe('permissions', () => {
  it('adds the read that every write needs, drops unknown names and repeats, and keeps a fixed order', () => {
    expect(normalizePermissions(['support:write', 'support:write', 'nonsense', 'overview:read'])).toEqual(['overview:read', 'support:read', 'support:write']);
    expect(normalizePermissions(['users:delete'])).toEqual(['users:read', 'users:delete']);
    expect(normalizePermissions([])).toEqual([]);
  });

  it('recognises only real permissions, not inherited object keys', () => {
    expect(isPermission('users:read')).toBe(true);
    expect(isPermission('toString')).toBe(false);
    expect(isPermission('__proto__')).toBe(false);
    expect(isPermission('admins:manage')).toBe(false); // managing admins is never a permission that can be handed out
  });

  it('gives the super admin everything, and everyone else exactly their role plus their extras', () => {
    expect(effectivePermissions({ isSuper: true }, [], [])).toEqual(ALL_PERMISSIONS);
    expect(effectivePermissions({ isSuper: false }, ['feedback:write'], ['survey:read'])).toEqual(['feedback:read', 'feedback:write', 'survey:read']);
    expect(effectivePermissions({ isSuper: false }, [], [])).toEqual([]);
  });
});
