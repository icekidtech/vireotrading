import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { count, desc } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { adminActions } from '../db/schema.js';
import { PAGE_SIZE } from './admin.schemas.js';

@Injectable()
export class AuditService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async record(admin: { email: string }, action: string, target: string | null = null): Promise<void> {
    await this.db.insert(adminActions).values({ adminEmail: admin.email, action, target });
  }

  async list(page: number) {
    const [rows, [total]] = await Promise.all([
      this.db.select().from(adminActions).orderBy(desc(adminActions.createdAt)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
      this.db.select({ n: count() }).from(adminActions),
    ]);
    return { actions: rows, total: total!.n, pageSize: PAGE_SIZE };
  }
}
