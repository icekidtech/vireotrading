// Redis connection check: connects with the REDIS_URL in backend/.env (or in the environment) the way the app does,
// then tests that it answers, stores a value that expires, and counts.
//
// Run from backend/:  pnpm check:redis        (or: node scripts/check-redis.mjs)
// It only touches one key it makes itself (check:redis:<random>) and deletes it. The password is never printed.

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Redis } from 'ioredis';

const envPath = join(dirname(fileURLToPath(import.meta.url)), '..', '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

const url = process.env.REDIS_URL?.trim();
if (!url) fail('REDIS_URL is not set. Put it in backend/.env.');
if (!/^rediss?:\/\//.test(url)) fail('REDIS_URL must start with redis:// or rediss://.');

let parsed;
try {
  parsed = new URL(url);
} catch {
  fail('REDIS_URL is not a valid address. If the password has special characters (@ : / # ? %), it must be URL-encoded: encodeURIComponent("the password").');
}

const tls = parsed.protocol === 'rediss:';
console.log(`Connecting to ${parsed.hostname}:${parsed.port || 6379} as "${decodeURIComponent(parsed.username) || 'default'}" ${tls ? 'with TLS (rediss://)' : 'without TLS (redis://)'} ...`);

const redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 10_000, retryStrategy: () => null });
let failed = false;
redis.on('error', (error) => {
  if (failed) return;
  failed = true;
  console.error(`\nCould not connect: ${error.code ?? error.name}: ${error.message}`);
  console.error(hint(error));
  process.exit(1);
});

try {
  // Commands are not queued while connecting (as in the app), so wait until the connection is ready.
  await new Promise((resolve, reject) => {
    if (redis.status === 'ready') return resolve();
    redis.once('ready', resolve);
    setTimeout(() => reject(new Error('Timed out after 10 seconds waiting for the connection')), 10_500).unref();
  });
  const key = `check:redis:${Math.random().toString(36).slice(2, 10)}`;
  const started = Date.now();
  const pong = await redis.ping();
  console.log(`PING            -> ${pong} (${Date.now() - started} ms)`);

  await redis.set(key, 'hello', 'EX', 30);
  const value = await redis.get(key);
  const ttl = await redis.ttl(key);
  console.log(`SET/GET with TTL -> ${value === 'hello' ? 'ok' : 'WRONG VALUE'} (expires in ${ttl} s)`);

  const first = await redis.incrby(`${key}:n`, 2);
  await redis.expire(`${key}:n`, 30);
  console.log(`INCRBY          -> ${first === 2 ? 'ok' : `unexpected ${first}`}`);

  await redis.del(key, `${key}:n`);
  const info = await redis.info('server');
  const version = /redis_version:(\S+)/.exec(info)?.[1];
  console.log(`Server          -> Redis ${version ?? '(version unknown)'}`);
  console.log('\nRedis works. This REDIS_URL is good to use.');
  await redis.quit();
} catch (error) {
  console.error(`\nA command failed: ${error.message}`);
  console.error(hint(error));
  redis.disconnect();
  process.exit(1);
}

function hint(error) {
  const text = `${error.code ?? ''} ${error.message}`;
  if (/WRONGPASS|NOAUTH|invalid username-password|AUTH/i.test(text)) return 'Hint: the username or password is wrong. Redis Cloud: the user is usually "default"; copy the password again.';
  if (/ECONNRESET|socket hang up|EPROTO|wrong version number|SSL/i.test(text)) return `Hint: the server and the address disagree about encryption. Try ${tls ? 'redis://' : 'rediss://'} instead of ${tls ? 'rediss://' : 'redis://'}.`;
  if (/ENOTFOUND|EAI_AGAIN/i.test(text)) return 'Hint: the host name was not found. Check it for typos.';
  if (/ETIMEDOUT|timed out|ECONNREFUSED/i.test(text)) return 'Hint: nothing answered at that host and port. Check the port, and that the database allows connections from this machine (Redis Cloud: its access rules / allowlist).';
  return '';
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
