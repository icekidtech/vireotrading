import { Controller, Get, Query } from '@nestjs/common';
import { calendarQuerySchema, newsQuerySchema, type CalendarQueryParams, type NewsQueryParams } from './news.schemas.js';
import { NewsService } from './news.service.js';

/** Headlines and the economic calendar. They are read from what the server keeps: asking never calls a news provider. */
@Controller('news')
export class NewsController {
  constructor(private readonly news: NewsService) {}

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
}
