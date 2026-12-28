// The Vercel entry point. It runs the backend exactly as our own build compiled it (dist/), instead of leaving Vercel to
// compile the TypeScript, which does not reliably keep what NestJS needs to wire its parts together.
// dist/serverless.bundle.mjs is the whole backend and its packages in one file (scripts/bundle-serverless.mjs), so Vercel has no
// packages to find or ship separately.
// Loading is inside the try on purpose: any failure, even a missing file, is written to the runtime log with its reason and
// answered with a plain 503, instead of Vercel's unexplained FUNCTION_INVOCATION_FAILED page.
let loaded;

export default async function handler(req, res) {
  try {
    loaded ??= await import('../dist/serverless.bundle.mjs');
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
