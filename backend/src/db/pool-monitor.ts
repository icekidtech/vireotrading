import type { Logger } from '@nestjs/common';

interface PoolLike {
  readonly waitingCount: number;
  readonly totalCount: number;
  readonly options: { max?: number };
}

const CHECK_EVERY_MS = 5000;
const WARN_AT_MOST_EVERY_MS = 60_000;

/**
 * Watches the database connection pool. Requests normally borrow a connection for a few milliseconds, so none should be
 * left waiting. If some are, the pool is saturated: warn (at most once a minute), so the problem shows in the logs long
 * before users feel it. Returns a function that stops the watching.
 */
export function watchPool(pool: PoolLike, logger: Pick<Logger, 'warn'>, now: () => number = Date.now): () => void {
  let lastWarning = 0;
  const timer = setInterval(() => {
    if (pool.waitingCount === 0) return;
    if (now() - lastWarning < WARN_AT_MOST_EVERY_MS) return;
    lastWarning = now();
    logger.warn(
      `The database connection pool is busy: ${pool.waitingCount} requests are waiting for one of its ${pool.options.max ?? '?'} connections. ` +
        `If this keeps happening, raise DATABASE_POOL_MAX, or connect through the database provider's connection pooler.`,
    );
  }, CHECK_EVERY_MS);
  timer.unref(); // never keeps the process alive on its own
  return () => clearInterval(timer);
}
