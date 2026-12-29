import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheModule } from '../cache/cache.module.js';
import type { Env } from '../config/env.js';
import { NewsController } from './news.controller.js';
import { NEWS_FEEDS, NewsService, type NewsFeeds } from './news.service.js';
import { DrizzleNewsStore, NEWS_STORE } from './news.store.js';
import { centralBankFeed } from './sources/central-bank.js';
import { currentsFeed } from './sources/currents.js';

@Module({
  imports: [CacheModule],
  controllers: [NewsController],
  providers: [
    {
      provide: NEWS_FEEDS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): NewsFeeds => {
        const logger = new Logger('News');
        const news: NewsFeeds['news'] = [centralBankFeed('fed'), centralBankFeed('ecb')];
        const sources: NewsFeeds['sources'] = [
          { id: 'fed', label: 'Federal Reserve' },
          { id: 'ecb', label: 'European Central Bank' },
        ];

        const currentsKey = config.get('CURRENTS_API_KEY', { infer: true });
        if (currentsKey) {
          news.push(currentsFeed(currentsKey));
          sources.push({ id: 'currents', label: 'Currents', credit: { text: 'Powered by Currents News API', url: 'https://currentsapi.services/' } });
        } else logger.warn('CURRENTS_API_KEY is not set: general finance news is off');

        // No economic calendar source for now: the feed slot is there, and the pages hide the calendar while it is empty.
        const calendar: NewsFeeds['calendar'] = null;

        return { news, calendar, sources };
      },
    },
    { provide: NEWS_STORE, useClass: DrizzleNewsStore },
    NewsService,
  ],
  exports: [NewsService],
})
export class NewsModule {}
