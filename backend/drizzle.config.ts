import { defineConfig } from 'drizzle-kit';
import { databaseSsl } from './src/db/ssl.js';

// Same connection rules as the server (see src/db/database.module.ts): TLS with the certificate always checked.
// drizzle-kit takes a TLS setting only with separate host/user/password fields, so the address is split here.
const address = new URL(process.env.DATABASE_URL ?? 'postgresql://localhost/postgres');
const ssl = databaseSsl(/^(true|1|yes|on)$/i.test(process.env.DATABASE_SSL ?? ''), process.env.DATABASE_SSL_CA || undefined);

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    host: address.hostname,
    port: address.port ? Number(address.port) : 5432,
    user: decodeURIComponent(address.username),
    password: decodeURIComponent(address.password),
    database: decodeURIComponent(address.pathname.slice(1)) || 'postgres',
    ssl: ssl ?? false,
  },
});
