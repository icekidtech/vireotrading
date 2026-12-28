import { z } from 'zod';
import { MAX_MESSAGE_LENGTH } from '../support/support.schemas.js';

export const PAGE_SIZE = 25;

export const idSchema = z.uuid();
const page = z.coerce.number().int().min(1).max(10_000).default(1);
export const usersQuerySchema = z.object({ q: z.string().trim().max(100).optional(), filter: z.enum(['all', 'admins', 'suspended', 'unconfirmed']).default('all'), page });
export type UsersQuery = z.infer<typeof usersQuerySchema>;
export const inboxQuerySchema = z.object({ show: z.enum(['open', 'all']).default('open'), page });
export type InboxQuery = z.infer<typeof inboxQuerySchema>;
export const pageSchema = z.object({ page });

export const replySchema = z.object({ body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) });
export type ReplyBody = z.infer<typeof replySchema>;
export const handledSchema = z.object({ handled: z.boolean() });
export type HandledBody = z.infer<typeof handledSchema>;
export const roleSchema = z.object({ role: z.enum(['user', 'admin']) });
export type RoleBody = z.infer<typeof roleSchema>;
