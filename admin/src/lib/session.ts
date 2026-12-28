// The admin's session cookies. Their own names: on one machine the product app and this one share cookies otherwise,
// and signing in to one would sign you out of the other.

const isProduction = process.env.NODE_ENV === "production";
export const ACCESS_COOKIE = isProduction ? "__Host-vta_at" : "vta_at";
export const REFRESH_COOKIE = isProduction ? "__Host-vta_rt" : "vta_rt";

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

// Strict: nothing on another site has any business arriving here signed in.
const base = (maxAge: number) => ({ httpOnly: true as const, secure: isProduction, sameSite: "strict" as const, path: "/", maxAge });

export const sessionCookies = (tokens: TokenPair) => [
  { name: ACCESS_COOKIE, value: tokens.accessToken, options: base(Math.max(tokens.expiresIn - 30, 1)) },
  // Shorter than the product's: an admin session left idle for a day ends.
  { name: REFRESH_COOKIE, value: tokens.refreshToken, options: base(24 * 60 * 60) },
];

export function parseTokenPair(data: unknown): TokenPair | null {
  const { accessToken, refreshToken, expiresIn } = (data ?? {}) as Record<string, unknown>;
  return typeof accessToken === "string" && accessToken && typeof refreshToken === "string" && refreshToken && typeof expiresIn === "number" ? { accessToken, refreshToken, expiresIn } : null;
}
