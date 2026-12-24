import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { drawings } from '../db/schema.js';
import { findSymbol } from '../market-data/symbols.js';
import { DATA_SCHEMAS, styleSchema, type CreateDrawingBody, type DrawingKind, type UpdateDrawingBody } from './drawings.schemas.js';

/** Most drawings one person can keep on one market, so a runaway page or script cannot fill the database. */
export const MAX_DRAWINGS_PER_SYMBOL = 200;

export interface Drawing {
  id: string;
  symbol: string;
  kind: string;
  data: Record<string, unknown>;
  style: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const columns = {
  id: drawings.id,
  symbol: drawings.symbol,
  kind: drawings.kind,
  data: drawings.data,
  style: drawings.style,
  createdAt: drawings.createdAt,
  updatedAt: drawings.updatedAt,
};

/** Every query is scoped to the signed-in user: a drawing that is not yours is simply not found. */
@Injectable()
export class DrawingsService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  list(userId: string, symbol: string): Promise<Drawing[]> {
    return this.db
      .select(columns)
      .from(drawings)
      .where(and(eq(drawings.userId, userId), eq(drawings.symbol, symbol.toUpperCase())))
      .orderBy(asc(drawings.createdAt));
  }

  async create(userId: string, body: CreateDrawingBody): Promise<Drawing> {
    const symbol = body.symbol.toUpperCase();
    if (!findSymbol(symbol)) throw new BadRequestException('Unknown symbol');
    const data = this.parseData(body.kind, body.data);

    return this.db.transaction(async (tx) => {
      // One at a time per person and market, so two quick requests cannot both slip under the limit.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`drawings:${userId}:${symbol}`}))`);

      if (body.id) {
        const [existing] = await tx.select({ ...columns, userId: drawings.userId }).from(drawings).where(eq(drawings.id, body.id)).limit(1);
        if (existing) {
          // The same request sent again (a retry) gives back what was created; someone else's id is refused.
          if (existing.userId !== userId) throw new ConflictException('That id is already in use');
          const { userId: _owner, ...same } = existing;
          return same;
        }
      }

      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(drawings).where(and(eq(drawings.userId, userId), eq(drawings.symbol, symbol)));
      if (count >= MAX_DRAWINGS_PER_SYMBOL) {
        throw new ConflictException(`You can keep up to ${MAX_DRAWINGS_PER_SYMBOL} drawings on one market. Delete some to add more.`);
      }

      const [created] = await tx
        .insert(drawings)
        .values({ ...(body.id ? { id: body.id } : {}), userId, symbol, kind: body.kind, data, style: body.style })
        .returning(columns);
      return created!;
    });
  }

  async update(userId: string, id: string, body: UpdateDrawingBody): Promise<Drawing> {
    const [current] = await this.db.select(columns).from(drawings).where(and(eq(drawings.id, id), eq(drawings.userId, userId))).limit(1);
    if (!current) throw new NotFoundException('Drawing not found');

    const data = body.data === undefined ? current.data : this.parseData(current.kind as DrawingKind, body.data);
    const style = body.style ? styleSchema.parse({ ...current.style, ...body.style }) : current.style;

    // Scoped again in the write itself, so a drawing deleted or taken over in between cannot be changed.
    const [updated] = await this.db
      .update(drawings)
      .set({ data, style, updatedAt: new Date() })
      .where(and(eq(drawings.id, id), eq(drawings.userId, userId)))
      .returning(columns);
    if (!updated) throw new NotFoundException('Drawing not found');
    return updated;
  }

  async remove(userId: string, id: string): Promise<void> {
    const rows = await this.db.delete(drawings).where(and(eq(drawings.id, id), eq(drawings.userId, userId))).returning({ id: drawings.id });
    if (rows.length === 0) throw new NotFoundException('Drawing not found');
  }

  private parseData(kind: DrawingKind, data: Record<string, unknown>): Record<string, unknown> {
    const parsed = DATA_SCHEMAS[kind].safeParse(data);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'data'}: ${i.message}`).join('; '));
    return parsed.data;
  }
}
