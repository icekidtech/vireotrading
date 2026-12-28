import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Env } from '../config/env.js';
import { watchPool } from './pool-monitor.js';
import { databaseSsl } from './ssl.js';
import { relations } from './relations.js';

// The connection pool is closed by Nest's Drizzle module when the app shuts down.
@Module({
  imports: [
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const pool = new Pool({
          connectionString: config.get('DATABASE_URL', { infer: true }),
          max: config.get('DATABASE_POOL_MAX', { infer: true }),
          // One stuck or slow query must not hold a connection (and make everyone else wait) for long.
          connectionTimeoutMillis: 5_000,
          statement_timeout: 10_000,
          idleTimeoutMillis: 30_000,
          ssl: databaseSsl(config.get('DATABASE_SSL', { infer: true }), config.get('DATABASE_SSL_CA', { infer: true })),
        });
        watchPool(pool, new Logger('DatabasePool'));
        return { db: drizzle({ client: pool, relations }) };
      },
    }),
  ],
})
export class DatabaseModule {}
