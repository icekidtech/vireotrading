/**
 * Whether the backend runs as short-lived Vercel functions rather than one long-running server. A function can be started and
 * stopped at any moment, many copies can run at once, and nothing runs between requests, so the parts that need a process that
 * stays up (live price connections, timers) are left out and done another way (see the notes where this is used).
 */
export function onFunctionHost(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VERCEL);
}
