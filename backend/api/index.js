// The Vercel entry point. It runs the backend exactly as our own build compiled it (dist/), instead of leaving Vercel to
// compile the TypeScript, which does not reliably keep what NestJS needs to wire its parts together.
// Loading is inside the try on purpose: any failure, even a missing file, is written to the runtime log with its reason and
// answered with a plain 503, instead of Vercel's unexplained FUNCTION_INVOCATION_FAILED page.
let loaded;

// Packages that NestJS and the database driver load by name while running. Vercel decides which packages to ship by reading
// the code for import statements, and cannot see these, so they are named here. Never called.
void [() => import('pg'), () => import('@nestjs/platform-express'), () => import('ioredis')];

export default async function handler(req, res) {
  try {
    loaded ??= await import('../dist/serverless.js');
    (await loaded.handler())(req, res);
  } catch (error) {
    loaded = undefined; // try again on the next request
    console.error('Backend failed to start:', error && error.stack ? error.stack : error);
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ statusCode: 503, message: 'The service is starting up or unavailable. Please try again shortly.' }));
  }
}
