import { BadRequestException, ConflictException, HttpException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, sql } from 'drizzle-orm';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Database } from '../db/database.js';
import { indicators } from '../db/schema.js';
import {
  indicatorStyleSchema,
  PARAM_SCHEMAS,
  type CreateIndicatorBody,
  type IndicatorKind,
  type UpdateIndicatorBody,
} from './indicators.schemas.js';

/** Most indicators one person can have on their charts. */
export const MAX_INDICATORS_PER_USER = 20;
/** Most changes to indicators one person can make in a minute (a person editing by hand makes a few). */
export const MAX_INDICATOR_WRITES_PER_MINUTE = 60;

export interface Indicator {
  id: string;
  kind: string;
  params: Record<string, unknown>;
  style: Record<string, unknown>;
  visible: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const columns = {
  id: indicators.id,
  kind: indicators.kind,
  params: indicators.params,
  style: indicators.style,
  visible: indicators.visible,
  createdAt: indicators.createdAt,
  updatedAt: indicators.updatedAt,
};

/** Every query is scoped to the signed-in user: an indicator that is not yours is simply not found. */
@Injectable()
export class IndicatorsService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
  ) {}

  private async countWrite(userId: string): Promise<void> {
    const minute = Math.floor(Date.now() / 60_000);
    const used = await this.cache.increment(`indicators:writes:${userId}:${minute}`, 90);
    if (used > MAX_INDICATOR_WRITES_PER_MINUTE) {
      throw new HttpException("You're changing indicators very fast. Wait a few seconds and try again.", HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  list(userId: string): Promise<Indicator[]> {
    return this.db.select(columns).from(indicators).where(eq(indicators.userId, userId)).orderBy(asc(indicators.createdAt));
  }

  async create(userId: string, body: CreateIndicatorBody): Promise<Indicator> {
    await this.countWrite(userId);
    const params = this.parseParams(body.kind, body.params);

    return this.db.transaction(async (tx) => {
      // One at a time per person, so two quick requests cannot both slip under the limit.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`indicators:${userId}`}))`);

      if (body.id) {
        const [existing] = await tx.select({ ...columns, userId: indicators.userId }).from(indicators).where(eq(indicators.id, body.id)).limit(1);
        if (existing) {
          // The same request sent again (a retry) gives back what was created; someone else's id is refused.
          if (existing.userId !== userId) throw new ConflictException('That id is already in use');
          const { userId: _owner, ...same } = existing;
          return same;
        }
      }

      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(indicators).where(eq(indicators.userId, userId));
      if (count >= MAX_INDICATORS_PER_USER) {
        throw new ConflictException(`You can have up to ${MAX_INDICATORS_PER_USER} indicators. Remove some to add more.`);
      }

      const [created] = await tx
        .insert(indicators)
        .values({ ...(body.id ? { id: body.id } : {}), userId, kind: body.kind, params, style: body.style, visible: body.visible ?? true })
        .returning(columns);
      return created!;
    });
  }

  async update(userId: string, id: string, body: UpdateIndicatorBody): Promise<Indicator> {
    await this.countWrite(userId);
    const [current] = await this.db.select(columns).from(indicators).where(and(eq(indicators.id, id), eq(indicators.userId, userId))).limit(1);
    if (!current) throw new NotFoundException('Indicator not found');

    const params = body.params === undefined ? current.params : this.parseParams(current.kind as IndicatorKind, body.params);
    const style = body.style ? indicatorStyleSchema.parse({ ...current.style, ...body.style }) : current.style;

    // Scoped again in the write itself, so an indicator deleted in between cannot be changed.
    const [updated] = await this.db
      .update(indicators)
      .set({ params, style, visible: body.visible ?? current.visible, updatedAt: new Date() })
      .where(and(eq(indicators.id, id), eq(indicators.userId, userId)))
      .returning(columns);
    if (!updated) throw new NotFoundException('Indicator not found');
    return updated;
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.countWrite(userId);
    const rows = await this.db.delete(indicators).where(and(eq(indicators.id, id), eq(indicators.userId, userId))).returning({ id: indicators.id });
    if (rows.length === 0) throw new NotFoundException('Indicator not found');
  }

  private parseParams(kind: IndicatorKind, params: Record<string, unknown>): Record<string, unknown> {
    const parsed = PARAM_SCHEMAS[kind].safeParse(params);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'params'}: ${i.message}`).join('; '));
    return parsed.data;
  }
}
