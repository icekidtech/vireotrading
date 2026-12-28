// Creates and removes admins. An admin is always a new account made here: there is no way to promote an existing one.
//
// Run from backend/:  pnpm admin:create                      asks for the email and the password
//                     pnpm admin:list
//                     pnpm admin:revoke someone@example.com  takes the role away; the account stays
// Uses DATABASE_URL from backend/.env (or the environment), so whoever can run it already controls the database.

import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { PasswordHasher } from '@nestjs/authentication';
import pg from 'pg';
import { z } from 'zod';

// An admin can read and delete every account, so more is asked of the password than at sign-up.
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128; // The most that sign-in accepts.
// The same rule as sign-in, or the address could be stored in a form that never matches.
const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

class Refused extends Error {}
const fail = (message) => {
  throw new Refused(message);
};

/** Asks on the terminal. With `secret`, what is typed is not shown. */
function prompter() {
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const terminal = Boolean(process.stdin.isTTY);
  const rl = createInterface({ input: process.stdin, output, terminal });
  rl.on('SIGINT', () => {
    process.stdout.write('\nCancelled. Nothing was created.\n');
    process.exit(130);
  });
  // Read line by line, so that piped input isn't lost between questions.
  const lines = rl[Symbol.asyncIterator]();
  return {
    async ask(question, { secret = false } = {}) {
      process.stdout.write(question);
      muted = secret;
      const { value, done } = await lines.next();
      muted = false;
      if (secret || !terminal) process.stdout.write('\n');
      if (done) fail('Cancelled. Nothing was created.');
      return value;
    },
    close: () => rl.close(),
  };
}

async function create(client) {
  const { ask, close } = prompter();
  try {
    const parsed = emailSchema.safeParse(await ask('Admin email: '));
    if (!parsed.success) fail('That is not an email address.');
    const email = parsed.data;
    const taken = 'An account with this email already exists. Admins are new accounts only: use another address.';
    if ((await client.query('select 1 from users where email = $1', [email])).rowCount) fail(taken);

    const password = await ask(`Password (at least ${MIN_PASSWORD_LENGTH} characters): `, { secret: true });
    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) fail(`Use ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`);
    if ((await ask('Password again: ', { secret: true })) !== password) fail('The two passwords are not the same.');

    const hash = await new PasswordHasher().hash(password);
    await client.query('begin');
    // The address counts as confirmed: whoever runs this is vouching for it.
    const made = await client.query(`insert into users (email, password_hash, role, email_verified_at) values ($1, $2, 'admin', now()) on conflict (email) do nothing`, [email, hash]);
    if (!made.rowCount) fail(taken);
    await client.query('insert into admin_actions (admin_email, action, target) values ($1, $2, $3)', ['command line', 'created admin', email]);
    await client.query('commit');
    console.log(`Admin ${email} created. Sign in to the admin dashboard with it.`);
  } finally {
    close();
  }
}

async function list(client) {
  const { rows } = await client.query("select email from users where role = 'admin' order by email");
  console.log(rows.length ? rows.map((row) => row.email).join('\n') : 'No admins yet.');
}

async function revoke(client, address) {
  const email = address?.trim().toLowerCase();
  if (!email) fail('Say which account: pnpm admin:revoke <email>');
  await client.query('begin');
  const { rowCount } = await client.query(`update users set role = 'user', updated_at = now() where email = $1 and role = 'admin'`, [email]);
  if (!rowCount) fail(`There is no admin with the address ${email}.`);
  await client.query('insert into admin_actions (admin_email, action, target) values ($1, $2, $3)', ['command line', 'removed admin', email]);
  await client.query('commit');
  console.log(`${email} is no longer an admin.`);
}

async function main() {
  const [command, address] = process.argv.slice(2);
  const run = { create, list, revoke }[command];
  if (!run) fail('Use: pnpm admin:create, pnpm admin:list or pnpm admin:revoke <email>');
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
    // Said before anything is changed, so that production is never mistaken for a local database. No password in it.
    console.log(`Database: ${client.database} on ${client.host}`);
    await run(client, address);
  } finally {
    // An unfinished transaction is rolled back when the connection closes.
    await client.end();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Refused ? error.message : `Failed: ${error.message}`);
  process.exitCode = 1;
}
