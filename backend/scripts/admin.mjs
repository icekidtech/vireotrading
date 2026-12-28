// Gives or takes away the admin role, for the first admin and for when nobody can get into the dashboard.
//
// Run from backend/:  pnpm admin:grant someone@example.com
//                     pnpm admin:revoke someone@example.com
//                     pnpm admin:list
// Uses DATABASE_URL from backend/.env (or the environment), so whoever can run it already controls the database.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const [command, address] = process.argv.slice(2);
const email = address?.trim().toLowerCase();
if (!['grant', 'revoke', 'list'].includes(command)) fail('Use: pnpm admin:grant <email>, pnpm admin:revoke <email> or pnpm admin:list');
if (command !== 'list' && !email) fail(`Say which account: pnpm admin:${command} <email>`);
if (!process.env.DATABASE_URL) fail('DATABASE_URL is not set. Put it in backend/.env.');

// The same rule as the server: with TLS on, the certificate is always checked.
let ssl;
if (/^(true|1|yes|on)$/i.test(process.env.DATABASE_SSL ?? '')) {
  const ca = process.env.DATABASE_SSL_CA?.trim();
  ssl = { rejectUnauthorized: true, ...(ca && { ca: ca.startsWith('-----BEGIN') ? ca.replace(/\\n/g, '\n') : readFileSync(resolve(ca), 'utf8') }) };
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl });
await client.connect();
try {
  if (command === 'list') {
    const { rows } = await client.query("select email from users where role = 'admin' order by email");
    console.log(rows.length ? rows.map((row) => row.email).join('\n') : 'No admins yet.');
  } else {
    const { rows } = await client.query(
      `update users set role = $1, updated_at = now() where email = $2 returning email_verified_at, created_at`,
      [command === 'grant' ? 'admin' : 'user', email],
    );
    if (!rows.length) fail(`No account for ${email}. Create it in the app first.`);
    await client.query('insert into admin_actions (admin_email, action, target) values ($1, $2, $3)', ['command line', command === 'grant' ? 'made admin' : 'removed admin', email]);
    console.log(command === 'grant' ? `${email} is now an admin.` : `${email} is no longer an admin.`);
    // An unconfirmed address proves nothing about who signed up with it.
    if (command === 'grant' && !rows[0].email_verified_at) console.log(`Note: this address is not confirmed. Check that this account is really yours (created ${rows[0].created_at.toISOString()}).`);
  }
} finally {
  await client.end();
}
