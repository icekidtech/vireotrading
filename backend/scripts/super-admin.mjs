// Creates and looks after super admins: the only accounts that can invite other admins and give them permissions.
//
// This is deliberately a script and not a route. There is no way to become a super admin from the app, the dashboard or the API, so
// someone who breaks into the app cannot make themselves one. Run it on your own computer, never on a server:
//
//   pnpm super-admin create            asks for an email, a name and a password (typed hidden)
//   pnpm super-admin reset-password    sets a new password for a super admin who is locked out, and signs them out everywhere
//   pnpm super-admin list              shows the super admins
//
// It uses DATABASE_URL from backend/.env, so whoever can run it already controls the database. It is not part of the build and
// is kept out of what Vercel uploads (.vercelignore).

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { PasswordHasher } from '@nestjs/authentication';
import pg from 'pg';

const MIN_PASSWORD_LENGTH = 8; // the same as ADMIN_MIN_PASSWORD_LENGTH in src/admin/admin.schemas.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const command = process.argv[2];
if (!['create', 'reset-password', 'list'].includes(command)) fail('Use: pnpm super-admin create | reset-password | list');
if (!process.env.DATABASE_URL) fail('DATABASE_URL is not set. Put it in backend/.env.');
if (process.env.VERCEL || process.env.CI) fail('This script is for a trusted computer, not for a server or a build.');

// The same rule as the server: with TLS on, the certificate is always checked.
let ssl;
if (/^(true|1|yes|on)$/i.test(process.env.DATABASE_SSL ?? '')) {
  const ca = process.env.DATABASE_SSL_CA?.trim();
  ssl = { rejectUnauthorized: true, ...(ca && { ca: ca.startsWith('-----BEGIN') ? ca.replace(/\\n/g, '\n') : readFileSync(resolve(root, ca), 'utf8') }) };
}

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const ask = (question) => new Promise((done) => rl.question(question, done));

/** Reads a line without showing it. */
function askHidden(question) {
  return new Promise((done) => {
    const original = rl._writeToOutput;
    process.stdout.write(question);
    rl._writeToOutput = () => {};
    rl.question('', (answer) => {
      rl._writeToOutput = original;
      process.stdout.write('\n');
      done(answer);
    });
  });
}

async function askPassword() {
  const password = await askHidden(`Password (at least ${MIN_PASSWORD_LENGTH} characters): `);
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 128) fail(`The password must be ${MIN_PASSWORD_LENGTH} to 128 characters.`);
  if (password !== (await askHidden('Type it again: '))) fail('The two passwords are not the same.');
  return password;
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl });
await client.connect();
try {
  if (command === 'list') {
    const { rows } = await client.query('select email, name, suspended_at, password_hash is null as pending from admins where is_super order by created_at');
    console.log(rows.length ? rows.map((row) => `${row.email} (${row.name})${row.suspended_at ? ' suspended' : ''}${row.pending ? ' no password yet' : ''}`).join('\n') : 'No super admins yet.');
  } else if (command === 'create') {
    const email = (await ask('Email: ')).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail('That is not a valid email address.');
    const name = (await ask('Name: ')).trim();
    if (name.length < 2 || name.length > 80) fail('The name must be 2 to 80 characters.');
    const password = await askPassword();
    const passwordHash = await new PasswordHasher().hash(password);
    const { rowCount } = await client.query(
      'insert into admins (email, name, password_hash, is_super) values ($1, $2, $3, true) on conflict (email) do nothing',
      [email, name, passwordHash],
    );
    if (!rowCount) fail(`There is already an admin with ${email}. To change a password use: pnpm super-admin reset-password`);
    await client.query('insert into admin_actions (admin_email, action, target) values ($1, $2, $3)', ['command line', 'created super admin', email]);
    console.log(`\n${email} is now a super admin. Sign in to the admin dashboard with it.`);
  } else {
    const email = (await ask('Email of the super admin: ')).trim().toLowerCase();
    const found = await client.query('select id from admins where email = $1 and is_super', [email]);
    if (!found.rowCount) fail(`No super admin has the email ${email}. (Other admins get a new link from the dashboard.)`);
    const password = await askPassword();
    const passwordHash = await new PasswordHasher().hash(password);
    await client.query('update admins set password_hash = $1, failed_sign_ins = 0, locked_until = null, updated_at = now() where id = $2', [passwordHash, found.rows[0].id]);
    await client.query('delete from admin_sessions where admin_id = $1', [found.rows[0].id]);
    await client.query('insert into admin_actions (admin_email, action, target) values ($1, $2, $3)', ['command line', 'reset a super admin password', email]);
    console.log(`\nThe password for ${email} is changed, and they are signed out everywhere.`);
  }
} finally {
  rl.close();
  await client.end();
}
