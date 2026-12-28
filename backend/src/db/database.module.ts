import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Env } from '../config/env.js';
import { watchPool } from './pool-monitor.js';
import { onFunctionHost } from '../runtime.js';
import { databaseSsl } from './ssl.js';
import { relations } from './relations.js';

// The connection pool is closed by Nest's Drizzle module when the app shuts down.
@Module({
  imports: [
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const functionHost = onFunctionHost();
        if (functionHost && /\.pooler\.supabase\.com:5432\//.test(config.get('DATABASE_URL', { infer: true }))) {
          new Logger('DatabasePool').warn(
            'DATABASE_URL uses the Supabase SESSION pooler (port 5432). On Vercel that allows few connections in total and fails with "max clients reached". Use the Transaction pooler address (port 6543) here (the build switches to 5432 by itself for migrations).',
          );
        }
        const pool = new Pool({
          connectionString: config.get('DATABASE_URL', { infer: true }),
          max: config.get('DATABASE_POOL_MAX', { infer: true }) ?? (functionHost ? 2 : 10),
          // One stuck or slow query must not hold a connection (and make everyone else wait) for long. On Vercel the limit is kept
          // by this program instead: the Supabase transaction pooler can refuse connections that send statement_timeout.
          connectionTimeoutMillis: 5_000,
          ...(functionHost ? { query_timeout: 10_000 } : { statement_timeout: 10_000 }),
          idleTimeoutMillis: functionHost ? 10_000 : 30_000,
          ssl: databaseSsl(config.get('DATABASE_SSL', { infer: true }), config.get('DATABASE_SSL_CA', { infer: true })),
        });
        watchPool(pool, new Logger('DatabasePool'));
        return { db: drizzle({ client: pool, relations }) };
      },
    }),
  ],
})
export class DatabaseModule {}
