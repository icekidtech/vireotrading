import { z } from 'zod';
import { MAX_MESSAGE_LENGTH } from '../support/support.schemas.js';

export const PAGE_SIZE = 25;

export const idSchema = z.uuid();
const page = z.coerce.number().int().min(1).max(10_000).default(1);
/** How many accounts one page of the users list can hold. */
export const USER_PAGE_SIZES = [25, 50, 100] as const;
export const usersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  filter: z.enum(['all', 'confirmed', 'unconfirmed', 'suspended', 'online', 'new']).default('all'),
  page,
  pageSize: z.enum(['25', '50', '100']).default('25').transform(Number),
});
export type UsersQuery = z.infer<typeof usersQuerySchema>;
export const inboxQuerySchema = z.object({ show: z.enum(['open', 'handled', 'all']).default('open'), page, pageSize: z.enum(['25', '50', '100']).default('25').transform(Number) });
export type InboxQuery = z.infer<typeof inboxQuerySchema>;
export const liveQuerySchema = z.object({ after: z.iso.datetime().pipe(z.coerce.date()).optional() });
export type LiveQuery = z.infer<typeof liveQuerySchema>;
export const pageSchema = z.object({ page });
export const activityQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  kind: z.enum(['all', 'account', 'support', 'people', 'team']).default('all'),
  admin: z.string().trim().max(254).optional(),
  range: z.enum(['today', 'week', 'month', 'all']).default('all'),
  page,
  pageSize: z.enum(['25', '50', '100']).default('25').transform(Number),
});
export type ActivityQuery = z.infer<typeof activityQuerySchema>;

export const replySchema = z.object({ body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) });
export type ReplyBody = z.infer<typeof replySchema>;
export const handledSchema = z.object({ handled: z.boolean() });
export type HandledBody = z.infer<typeof handledSchema>;

/** Admin passwords are held to a higher bar than traders'. The same number is in scripts/super-admin.mjs. */
export const ADMIN_MIN_PASSWORD_LENGTH = 8;
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const adminPassword = z.string().min(ADMIN_MIN_PASSWORD_LENGTH, `Use at least ${ADMIN_MIN_PASSWORD_LENGTH} characters`).max(128);

export const adminLoginSchema = z.object({ email, password: z.string().min(1).max(128) });
export type AdminLoginBody = z.infer<typeof adminLoginSchema>;
export const forgotAdminPasswordSchema = z.object({ email });
export type ForgotAdminPasswordBody = z.infer<typeof forgotAdminPasswordSchema>;
export const acceptInviteSchema = z.object({ token: z.string().min(20).max(200), password: adminPassword });
export type AcceptInviteBody = z.infer<typeof acceptInviteSchema>;
export const changeAdminPasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: adminPassword });
export type ChangeAdminPasswordBody = z.infer<typeof changeAdminPasswordSchema>;

const personName = z.string().trim().min(2).max(80);
/** A name for yourself: plain text on one line. */
export const updateProfileSchema = z.object({ name: z.string().trim().min(2, 'Use at least 2 characters').max(80).regex(/^[^\p{Cc}<>]+$/u, 'Use letters, numbers and ordinary punctuation only') });
export type UpdateProfileBody = z.infer<typeof updateProfileSchema>;
const permissionList = z.array(z.string().max(40)).max(40).default([]);
const roleName = z.string().trim().min(2).max(40);
export const createAdminSchema = z.object({ email, name: personName, roleId: z.uuid().nullable().default(null), permissions: permissionList });
export type CreateAdminBody = z.infer<typeof createAdminSchema>;
export const updateAdminSchema = z.object({ name: personName.optional(), roleId: z.uuid().nullable().optional(), permissions: permissionList.optional() });
export type UpdateAdminBody = z.infer<typeof updateAdminSchema>;
export const resolveSchema = z.object({ resolved: z.boolean() });
export type ResolveBody = z.infer<typeof resolveSchema>;
export const noteSchema = z.object({ body: z.string().trim().min(1).max(2000) });
export type NoteBody = z.infer<typeof noteSchema>;
export const feedbackReplySchema = z.object({ body: z.string().trim().min(1).max(1500) });
export type FeedbackReplyBody = z.infer<typeof feedbackReplySchema>;
export const roleBodySchema = z.object({ name: roleName, permissions: permissionList });
export type RoleBody = z.infer<typeof roleBodySchema>;
