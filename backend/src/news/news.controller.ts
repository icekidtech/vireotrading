import { createHash, timingSafeEqual } from 'node:crypto';
import { Controller, Get, Headers, NotFoundException, Query, UnauthorizedException } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { calendarQuerySchema, newsQuerySchema, type CalendarQueryParams, type NewsQueryParams } from './news.schemas.js';
import { NewsService } from './news.service.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Headlines and the economic calendar. They are read from what the server keeps: asking never calls a news provider. */
@Controller('news')
export class NewsController {
  private readonly cronSecret: string | undefined;

  constructor(
    private readonly news: NewsService,
    config: ConfigService<Env, true>,
  ) {
    this.cronSecret = config.get('CRON_SECRET', { infer: true });
  }

  @Get()
  list(@Query({ schema: newsQuerySchema }) query: NewsQueryParams) {
    return this.news.getNews(query);
  }

  @Get('calendar')
  calendar(@Query({ schema: calendarQuerySchema }) query: CalendarQueryParams) {
    return this.news.getCalendar(query);
  }

  @Get('sources')
  async sources() {
    return { sources: await this.news.sourceStatus() };
  }

  /**
   * Runs whatever feed is due (each keeps its own interval, budget and lock, so calling more often than needed is harmless).
   * Called by Vercel's scheduled job, which sends CRON_SECRET as a bearer token. Not for people: it does not exist without the
   * secret, and a wrong or missing token is refused.
   */
  @Public()
  @Get('refresh')
  async refresh(@Headers('authorization') authorization: string | undefined) {
    if (!this.cronSecret) throw new NotFoundException();
    if (!authorization || !timingSafeEqual(digest(authorization), digest(`Bearer ${this.cronSecret}`))) throw new UnauthorizedException();
    await this.news.tick();
    return { ok: true };
  }
}
