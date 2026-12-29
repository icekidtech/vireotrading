// The admin's session cookie. Its own name: on one machine the product app and this one share cookies otherwise, and signing in to one
// would sign you out of the other. The value is an admin session token, which means nothing to the product's side of the backend.

const isProduction = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = isProduction ? "__Host-vta_s" : "vta_s";

export interface AdminSession {
  token: string;
  expiresAt: Date;
}

export function parseSession(data: unknown): AdminSession | null {
  const { token, expiresAt } = (data ?? {}) as Record<string, unknown>;
  const when = typeof expiresAt === "string" ? new Date(expiresAt) : null;
  return typeof token === "string" && token && when && !Number.isNaN(when.getTime()) ? { token, expiresAt: when } : null;
}

// Strict: nothing on another site has any business arriving here signed in. It ends when the session does.
export const sessionCookie = (session: AdminSession) => ({
  name: SESSION_COOKIE,
  value: session.token,
  options: { httpOnly: true as const, secure: isProduction, sameSite: "strict" as const, path: "/", expires: session.expiresAt },
});

/** The session cookie set to nothing and already expired. With the `__Host-` name used in production a browser ignores any change that is not also Secure, so a plain delete would leave the admin signed in. */
export const clearedSessionCookie = () => ({
  name: SESSION_COOKIE,
  value: "",
  options: { httpOnly: true as const, secure: isProduction, sameSite: "strict" as const, path: "/", maxAge: 0, expires: new Date(0) },
});
