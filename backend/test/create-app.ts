import { PGlite } from '@electric-sql/pglite';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { AiProvider } from '../src/ai/ai.providers.js';
import { AI_PROVIDERS } from '../src/ai/ai.service.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AppLogger } from '../src/logging/app-logger.js';
import { RESEND_CLIENT, type MailClient } from '../src/email/email.service.js';
import { relations } from '../src/db/relations.js';
import { CACHE_STORE } from '../src/cache/cache.store.js';
import { MARKET_PROVIDERS } from '../src/market-data/market-data.service.js';
import { LIVE_FEEDS } from '../src/market-data/live/live.types.js';
import { NEWS_FEEDS, type NewsFeeds } from '../src/news/news.service.js';
import { FakeLiveFeed } from './support/fake-live-feed.js';
import { FakeProvider } from './support/fake-provider.js';
import { InMemoryCacheStore } from './support/in-memory-cache.js';

/** What a sign-up sends besides email and password: the documents accepted, and a name. */
export const ACCEPTED = { termsVersion: '1.0', privacyVersion: '1.0', name: 'Test Person' };

export interface SentEmail {
  from: string;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  attachments?: { filename?: string; contentId?: string; contentType?: string; content?: unknown }[];
}

/**
 * The real app on an in-memory PostgreSQL engine (PGlite) with the project's real migrations.
 * Only two things are replaced, and only here in the tests: the database server, and the Resend
 * client, which records messages instead of sending them.
 */
export async function createApp(options: { mailConfigured?: boolean; aiProviders?: AiProvider[] } = {}) {
  const client = new PGlite();
  const db = drizzle({ client, relations });
  await migrate(db, { migrationsFolder: './drizzle' });

  const sent: SentEmail[] = [];
  const mailClient = {
    emails: {
      send: async (payload: SentEmail) => {
        sent.push(payload);
        return { data: { id: `test-${sent.length}` }, error: null };
      },
    },
  } as unknown as MailClient;

  // Log lines are collected, as parsed JSON, so tests can check what the server wrote.
  const logLines: Record<string, unknown>[] = [];
  const logger = new AppLogger({ level: 'verbose', format: 'json', colors: false, writeLine: (line) => logLines.push(JSON.parse(line)) });

  // No news providers in tests: the feeds are replaced by lists the tests can fill in.
  const newsFeeds: NewsFeeds = { news: [], calendar: null, sources: [] };

  const alpacaLive = new FakeLiveFeed('alpaca');
  const twelveLive = new FakeLiveFeed('twelvedata');
  const alpacaFake = new FakeProvider('alpaca');
  const twelveFake = new FakeProvider('twelvedata');

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(getDrizzleToken())
    .useValue(db)
    .overrideProvider(AppLogger)
    .useValue(logger)
    // No Redis and no live prices in tests: a memory cache and providers that answer from memory.
    .overrideProvider(CACHE_STORE)
    .useValue(new InMemoryCacheStore())
    .overrideProvider(MARKET_PROVIDERS)
    .useValue([alpacaFake, twelveFake])
    .overrideProvider(LIVE_FEEDS)
    .useValue([alpacaLive, twelveLive])
    .overrideProvider(NEWS_FEEDS)
    .useValue(newsFeeds)
    // No model calls in tests, whatever .env holds: none, or the stand-in a test passes.
    .overrideProvider(AI_PROVIDERS)
    .useValue(options.aiProviders ?? [])
    .overrideProvider(RESEND_CLIENT)
    .useValue(options.mailConfigured === false ? null : mailClient)
    // The real hash costs ~0.3 s and 128 MiB each; the algorithm is the same, only cheaper.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app); // the same setup as the real server: logger, request log, helmet, CORS, validation
  await app.init();
  return { app, db, client, sent, logLines, newsFeeds, alpacaFake, twelveFake, alpacaLive, twelveLive };
}

/** The ?token=... from the first link in an email. */
export function tokenFromEmail(email: SentEmail): string {
  const match = /[?&]token=([^"&\s<]+)/.exec(email.html ?? '');
  if (!match) throw new Error('No token link in the email');
  return decodeURIComponent(match[1]!);
}
