// Vercel build: apply database migrations on production deploys only, then compile.
// A failed migration stops the build, so the old version keeps serving and no code runs against a half-migrated database.
import { spawnSync } from 'node:child_process';

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { stdio: 'inherit', env });
  if (result.status !== 0) {
    console.error(`\n"${command} ${args.join(' ')}" failed, so the build is stopped.`);
    process.exit(result.status ?? 1);
  }
}

// Preview deploys (branches, pull requests) share the same environment variables, so they must never touch the production database.
if (process.env.VERCEL_ENV === 'production') {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set for the Production environment, so migrations cannot run.');
    process.exit(1);
  }
  console.log('Production deploy: applying database migrations…');
  // The running backend uses Supabase's Transaction pooler (port 6543), which cannot run migrations. The same address on the
  // Session pooler port (5432) can, so the migration step uses that: one DATABASE_URL setting serves both.
  const url = new URL(process.env.DATABASE_URL);
  if (url.hostname.endsWith('.pooler.supabase.com') && url.port === '6543') url.port = '5432';
  run('pnpm', ['migrate'], { ...process.env, DATABASE_URL: url.toString() });
} else {
  console.log(`Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? 'not set'}): they run on production deploys only.`);
}
run('pnpm', ['build']);
run('node', ['scripts/bundle-serverless.mjs']);
