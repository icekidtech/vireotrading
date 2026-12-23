import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { relations } from './relations.js';

export type Database = NodePgDatabase<typeof relations> & { $client: Pool };
