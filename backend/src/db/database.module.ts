import { Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DrizzleModule, InjectDrizzle } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Env } from '../config/env.js';
import type { Database } from './database.js';
import { relations } from './relations.js';

/** Closes the connection pool when the app shuts down. */
@Injectable()
export class DatabaseShutdown implements OnApplicationShutdown {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async onApplicationShutdown() {
    await this.db.$client.end();
  }
}

@Module({
  imports: [
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const pool = new Pool({
          connectionString: config.get('DATABASE_URL', { infer: true }),
          max: config.get('DATABASE_POOL_MAX', { infer: true }),
          ssl: config.get('DATABASE_SSL', { infer: true }) ? { rejectUnauthorized: true } : undefined,
        });
        return { db: drizzle({ client: pool, relations }) };
      },
    }),
  ],
  providers: [DatabaseShutdown],
})
export class DatabaseModule {}
