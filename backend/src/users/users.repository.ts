import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { users } from '../db/schema.js';

/** What the rest of the app sees of a user. The password hash never leaves this repository. */
export interface User {
  id: string;
  email: string;
  createdAt: Date;
}

const publicColumns = { id: users.id, email: users.email, createdAt: users.createdAt };

/** Drizzle wraps the driver's error: walk the causes. PostgreSQL's unique violation is 23505. */
function isUniqueViolation(error: unknown): boolean {
  for (let e = error as { code?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === '23505') return true;
  }
  return false;
}

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(email: string, passwordHash: string): Promise<User> {
    try {
      const [user] = await this.db.insert(users).values({ email, passwordHash }).returning(publicColumns);
      return user;
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Email already registered');
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    // A malformed id (from a forged or old token) is simply no user, not a database error.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
    const [user] = await this.db.select(publicColumns).from(users).where(eq(users.id, id)).limit(1);
    return user ?? null;
  }

  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | null> {
    const [row] = await this.db
      .select({ ...publicColumns, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (!row) return null;
    const { passwordHash, ...user } = row;
    return { user, passwordHash };
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, id));
  }
}
