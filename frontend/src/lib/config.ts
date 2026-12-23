import { z } from "zod";

const schema = z.object({
  /** The NestJS API. Called from the Next.js server only, so it is never sent to the browser. */
  BACKEND_URL: z.url(),
});

let cached: z.infer<typeof schema> | undefined;

/** Read lazily so a missing value fails the first request with a clear message, not the build. */
export function getConfig() {
  cached ??= schema.parse({ BACKEND_URL: process.env.BACKEND_URL });
  return cached;
}
