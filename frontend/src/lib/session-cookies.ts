// Cookie names and options for the session. Both tokens live only in httpOnly cookies set by
// the Next.js server: page scripts can never read them, so injected script has nothing to steal.

const isProduction = process.env.NODE_ENV === "production";

// The __Host- prefix makes browsers refuse the cookie unless it is Secure, host-only and Path=/.
// It is production-only because Safari does not store Secure cookies on http://localhost.
export const ACCESS_COOKIE = isProduction ? "__Host-vt_at" : "vt_at";
export const REFRESH_COOKIE = isProduction ? "__Host-vt_rt" : "vt_rt";
export const THEME_COOKIE = "vt_theme";

/** Matches the backend's default REFRESH_TOKEN_TTL. The backend is what actually enforces expiry. */
const REFRESH_COOKIE_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;
/** Drop the access cookie a little before the token expires, so an expired token is never sent. */
const ACCESS_EXPIRY_MARGIN_SECONDS = 30;

/** The theme is remembered in a cookie so the first paint has the right colours. The account is the source of truth. */
export function themeCookieOptions() {
  return { httpOnly: true, secure: isProduction, sameSite: "lax" as const, path: "/", maxAge: 365 * 24 * 60 * 60 };
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
}

interface CookieOptions {
  httpOnly: true;
  secure: boolean;
  // Lax, not Strict: a link from the marketing site must arrive signed in. Lax cookies are not
  // sent on cross-site POSTs, and Server Actions also check the request origin.
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

function base(maxAge: number): CookieOptions {
  return { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/", maxAge };
}

export function accessCookieOptions(expiresIn: number) {
  return base(Math.max(expiresIn - ACCESS_EXPIRY_MARGIN_SECONDS, 1));
}

export function refreshCookieOptions() {
  return base(REFRESH_COOKIE_MAX_AGE_SECONDS);
}

/** The shape of the two session cookies, for setting them on a request or response. */
export function sessionCookies(tokens: TokenPair) {
  return [
    { name: ACCESS_COOKIE, value: tokens.accessToken, options: accessCookieOptions(tokens.expiresIn) },
    { name: REFRESH_COOKIE, value: tokens.refreshToken, options: refreshCookieOptions() },
  ];
}

/**
 * The two session cookies, set to nothing and already expired: what signing out sends to the browser.
 *
 * In production the cookie names start with `__Host-`, and a browser ignores ANY Set-Cookie for such a name that is not also Secure,
 * a deletion included. A plain `cookies().delete(name)` has no Secure flag, so the browser kept the session and signing out did nothing
 * (the visitor was still sent from /login to the dashboard). Clearing must repeat the same attributes the cookie was set with.
 */
export function clearedSessionCookies() {
  return [ACCESS_COOKIE, REFRESH_COOKIE].map((name) => ({ name, value: "", options: { ...base(0), maxAge: 0, expires: new Date(0) } }));
}

export function parseTokenPair(data: unknown): TokenPair | null {
  if (typeof data !== "object" || data === null) return null;
  const { accessToken, refreshToken, expiresIn } = data as Record<string, unknown>;
  if (
    typeof accessToken !== "string" ||
    typeof refreshToken !== "string" ||
    typeof expiresIn !== "number" ||
    !accessToken ||
    !refreshToken
  ) {
    return null;
  }
  return { accessToken, refreshToken, expiresIn };
}
