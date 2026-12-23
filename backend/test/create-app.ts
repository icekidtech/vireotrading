import { PGlite } from '@electric-sql/pglite';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { AppModule } from '../src/app.module.js';
import { DatabaseShutdown } from '../src/db/database.module.js';
import { RESEND_CLIENT, type MailClient } from '../src/email/email.service.js';
import { relations } from '../src/db/relations.js';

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
export async function createApp(options: { mailConfigured?: boolean } = {}) {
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

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(getDrizzleToken())
    .useValue(db)
    .overrideProvider(DatabaseShutdown)
    .useValue({})
    .overrideProvider(RESEND_CLIENT)
    .useValue(options.mailConfigured === false ? null : mailClient)
    // The real hash costs ~0.3 s and 128 MiB each; the algorithm is the same, only cheaper.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .compile();

  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  await app.init();
  return { app, db, client, sent };
}

/** The ?token=... from the first link in an email. */
export function tokenFromEmail(email: SentEmail): string {
  const match = /[?&]token=([^"&\s<]+)/.exec(email.html ?? '');
  if (!match) throw new Error('No token link in the email');
  return decodeURIComponent(match[1]!);
}
