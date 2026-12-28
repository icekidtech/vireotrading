import { waitUntil } from '@vercel/functions';

/**
 * Whether the backend runs as short-lived Vercel functions rather than one long-running server. A function can be started and
 * stopped at any moment, many copies can run at once, and nothing runs between requests, so the parts that need a process that
 * stays up (live price connections, timers) are left out and done another way (see the notes where this is used).
 */
export function onFunctionHost(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VERCEL);
}

/**
 * Lets work that is not part of the answer (an email after a sign-up) finish after the response has been sent. A Vercel function
 * is frozen the moment it has answered, so without this such work can be cut off half way; on a server that stays running it
 * simply carries on by itself. The work's own errors are the caller's to handle.
 */
export function finishAfterResponse(work: Promise<unknown>): void {
  if (onFunctionHost()) waitUntil(work);
}
