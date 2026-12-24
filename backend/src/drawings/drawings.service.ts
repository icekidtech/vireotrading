import { BadRequestException, ConflictException, HttpException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Database } from '../db/database.js';
import { drawings } from '../db/schema.js';
import { findSymbol } from '../market-data/symbols.js';
import { DATA_SCHEMAS, styleSchema, type CreateDrawingBody, type DrawingKind, type RestoreManyBody, type UpdateDrawingBody } from './drawings.schemas.js';

/**
 * Most changes (place, move, restyle, delete) one person can make in a minute. A person working by hand makes a few
 * a minute; this only stops a runaway page or script from flooding the database. Counted in Redis, so it holds across
 * every server running the app.
 */
export const MAX_DRAWING_WRITES_PER_MINUTE = 120;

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
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
  ) {}

  /** Counts one change against the person's limit for this minute, and refuses it when they are over. */
  private async countWrite(userId: string): Promise<void> {
    const minute = Math.floor(Date.now() / 60_000);
    const used = await this.cache.increment(`drawings:writes:${userId}:${minute}`, 90);
    if (used > MAX_DRAWING_WRITES_PER_MINUTE) {
      throw new HttpException("You're drawing very fast. Wait a few seconds and try again.", HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  list(userId: string, symbol: string): Promise<Drawing[]> {
    return this.db
      .select(columns)
      .from(drawings)
      .where(and(eq(drawings.userId, userId), eq(drawings.symbol, symbol.toUpperCase())))
      .orderBy(asc(drawings.createdAt));
  }

  async create(userId: string, body: CreateDrawingBody): Promise<Drawing> {
    await this.countWrite(userId);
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
    await this.countWrite(userId);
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
    await this.countWrite(userId);
    const rows = await this.db.delete(drawings).where(and(eq(drawings.id, id), eq(drawings.userId, userId))).returning({ id: drawings.id });
    if (rows.length === 0) throw new NotFoundException('Drawing not found');
  }

  /**
   * Puts back drawings the person deleted, in one request (undoing "delete all" must not take 200 requests). Ids that
   * already exist for them are left as they are, so a retry is harmless; an id that is someone else's is refused.
   */
  async restoreMany(userId: string, items: RestoreManyBody['drawings']): Promise<Drawing[]> {
    await this.countWrite(userId);
    const symbol = items[0]!.symbol.toUpperCase();
    if (!findSymbol(symbol)) throw new BadRequestException('Unknown symbol');
    const prepared = items.map((item) => ({ id: item.id, userId, symbol, kind: item.kind, data: this.parseData(item.kind, item.data), style: item.style }));
    const ids = prepared.map((item) => item.id);

    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`drawings:${userId}:${symbol}`}))`);
      const existing = await tx.select({ id: drawings.id, userId: drawings.userId }).from(drawings).where(inArray(drawings.id, ids));
      if (existing.some((row) => row.userId !== userId)) throw new ConflictException('That id is already in use');
      const have = new Set(existing.map((row) => row.id));
      const missing = prepared.filter((item) => !have.has(item.id));

      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(drawings).where(and(eq(drawings.userId, userId), eq(drawings.symbol, symbol)));
      if (count + missing.length > MAX_DRAWINGS_PER_SYMBOL) {
        throw new ConflictException(`You can keep up to ${MAX_DRAWINGS_PER_SYMBOL} drawings on one market. Delete some to add more.`);
      }
      if (missing.length > 0) await tx.insert(drawings).values(missing);
      return tx.select(columns).from(drawings).where(and(eq(drawings.userId, userId), inArray(drawings.id, ids))).orderBy(asc(drawings.createdAt));
    });
  }

  /** Deletes the person's own drawings among `ids` in one go. Ids that are not theirs, or are already gone, are skipped. */
  async removeMany(userId: string, ids: string[]): Promise<{ deleted: number }> {
    await this.countWrite(userId);
    const rows = await this.db.delete(drawings).where(and(eq(drawings.userId, userId), inArray(drawings.id, ids))).returning({ id: drawings.id });
    return { deleted: rows.length };
  }

  private parseData(kind: DrawingKind, data: Record<string, unknown>): Record<string, unknown> {
    const parsed = DATA_SCHEMAS[kind].safeParse(data);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'data'}: ${i.message}`).join('; '));
    return parsed.data;
  }
}
