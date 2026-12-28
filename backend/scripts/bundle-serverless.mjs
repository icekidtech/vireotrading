// Packs the compiled backend (dist/) and every package it uses into ONE file, dist/serverless.bundle.mjs, for Vercel.
// Why: Vercel's runtime refuses require() of ES modules, and some packages (@nestjs/throttler) do exactly that to Nest's own
// ESM-only packages. Inside a bundle those links are resolved at build time, so nothing is loaded that way while running.
import { cpSync } from 'node:fs';
import { build } from 'esbuild';

// Packages that are optional for the libraries using them and are not installed: left as they are, so each library's own
// "is it installed?" check keeps working.
const optional = ['pg-native', '@nestjs/microservices', '@nestjs/websockets', '@nestjs/platform-socket.io', '@nestjs/platform-fastify', '@nestjs/mongoose', '@nestjs/typeorm', '@nestjs/sequelize', '@nestjs/mikro-orm', '@nestjs/graphql', '@nestjs/apollo', 'class-validator', 'class-transformer', 'cache-manager', '@fastify/static', '@fastify/view', 'kafkajs', 'mqtt', 'nats', 'amqplib', 'amqp-connection-manager', 'ioredis-mock'];

await build({
  entryPoints: ['dist/serverless.js'],
  outfile: 'dist/serverless.bundle.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  external: optional,
  logLevel: 'warning',
  // Bundled CommonJS packages call require() for Node's own modules; give them one.
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  plugins: [
    {
      // The email templates and logo are copied to dist/email/. The bundle sits in dist/, so that file's "next to me" becomes dist/email.
      name: 'email-files-location',
      setup(b) {
        b.onLoad({ filter: /dist[\\/]email[\\/]email\.service\.js$/ }, async (args) => {
          const { readFile } = await import('node:fs/promises');
          const source = await readFile(args.path, 'utf8');
          if (!source.includes('import.meta.dirname')) throw new Error('email.service.js no longer uses import.meta.dirname: update scripts/bundle-serverless.mjs');
          return { contents: source.replaceAll('import.meta.dirname', '(import.meta.dirname + "/email")'), loader: 'js' };
        });
      },
    },
  ],
});
// The certificates (public, not secret) travel with the bundle: only dist/ is shipped to Vercel.
cpSync('certs', 'dist/certs', { recursive: true });
console.log('Wrote dist/serverless.bundle.mjs');
