import { backendFetch } from "./backend";
import { parseTokenPair, type TokenPair } from "./session-cookies";

// Refresh tokens are single-use, and the backend treats a second use as theft and ends the whole
// sign-in. One page load can send several requests at once (the page, prefetches, other tabs), and
// each would try to refresh with the same token. So concurrent refreshes with the same token share
// one backend call, and the result is remembered briefly for requests that arrive just after.
//
// This is per server process. With several Next.js instances behind a load balancer, either use
// sticky sessions or move this to a shared lock (Redis).

const RESULT_TTL_MS = 20_000;

interface Entry {
  promise: Promise<TokenPair | null>;
  expiresAt: number;
}

const entries = new Map<string, Entry>();

function sweep(now: number) {
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(key);
  }
}

export function refreshTokens(refreshToken: string, clientIp?: string): Promise<TokenPair | null> {
  const now = Date.now();
  sweep(now);

  const existing = entries.get(refreshToken);
  if (existing) return existing.promise;

  const promise = backendFetch("/auth/refresh", {
    method: "POST",
    body: { refreshToken },
    clientIp,
  }).then((response) => (response.status === 200 ? parseTokenPair(response.data) : null));

  entries.set(refreshToken, { promise, expiresAt: now + RESULT_TTL_MS });
  return promise;
}

/** For tests. */
export function resetRefreshCache() {
  entries.clear();
}
