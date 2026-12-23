import { defineRelations } from 'drizzle-orm';
import * as schema from './schema.js';

export const relations = defineRelations(schema, (r) => ({
  users: { refreshTokens: r.many.refreshTokens() },
  refreshTokens: { user: r.one.users({ from: r.refreshTokens.userId, to: r.users.id }) },
}));
