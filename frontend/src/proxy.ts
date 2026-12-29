import { NextResponse, type NextRequest } from "next/server";
import { firstForwardedIp } from "@/lib/backend";
import { buildCsp, generateNonce } from "@/lib/csp";
import { refreshTokens } from "@/lib/refresh";
import { ACCESS_COOKIE, REFRESH_COOKIE, clearedSessionCookies, sessionCookies } from "@/lib/session-cookies";

// Runs before every page. It does three things:
//  1. sets a per-request Content-Security-Policy,
//  2. renews the session when the access token has expired but a refresh token remains
//     (cookies can only be written here, in actions and in route handlers, not while a page renders),
//  3. a quick redirect for signed-out visitors. This is only a convenience check: every page and
//     action still verifies the session with the backend before showing or changing anything.

const PROTECTED_PREFIXES = ["/dashboard", "/chart", "/news", "/playbooks", "/settings", "/support", "/api/market", "/api/drawings", "/api/indicators", "/api/news", "/api/support"];
const GUEST_ONLY_PATHS = ["/login", "/register"];

const isProtected = (path: string) => PROTECTED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
const isGuestOnly = (path: string) => GUEST_ONLY_PATHS.includes(path);

/** Ends the session in the browser: with the same attributes it was set with, or a `__Host-` cookie is not removed (see clearedSessionCookies). */
function clearSession(response: NextResponse) {
  for (const cookie of clearedSessionCookies()) response.cookies.set(cookie.name, cookie.value, cookie.options);
}

function redirectTo(request: NextRequest, path: string, csp: string) {
  const response = NextResponse.redirect(new URL(path, request.url));
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export async function proxy(request: NextRequest) {
  const nonce = generateNonce();
  const { pathname } = request.nextUrl;
  const csp = buildCsp(nonce, process.env.NODE_ENV === "development");

  let accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  let renewed: ReturnType<typeof sessionCookies> | null = null;
  let sessionEnded = false;

  if (!accessToken && refreshToken) {
    const clientIp = firstForwardedIp(request.headers.get("x-forwarded-for"));
    const tokens = await refreshTokens(refreshToken, clientIp);
    if (tokens) {
      renewed = sessionCookies(tokens);
      accessToken = tokens.accessToken;
      // Pages rendered for this very request must see the new cookies too.
      for (const cookie of renewed) request.cookies.set(cookie.name, cookie.value);
    } else {
      sessionEnded = true;
      request.cookies.delete(REFRESH_COOKIE);
    }
  }

  const signedIn = Boolean(accessToken);

  if (isProtected(pathname) && !signedIn) {
    // Data requests from the chart get a plain 401 the page can act on, not a redirect to an HTML page.
    if (pathname.startsWith("/api/")) {
      const unauthorized = NextResponse.json({ message: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
      if (sessionEnded) clearSession(unauthorized);
      return unauthorized;
    }
    const response = redirectTo(request, "/login", csp);
    if (sessionEnded) clearSession(response);
    return response;
  }
  if (isGuestOnly(pathname) && signedIn) {
    const response = redirectTo(request, "/dashboard", csp);
    for (const cookie of renewed ?? []) response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  }

  // Signed in, the Support page has the chat and feedback as well as the ways to contact us.
  if (pathname === "/contact" && signedIn) {
    const response = redirectTo(request, "/support", csp);
    for (const cookie of renewed ?? []) response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  requestHeaders.set("cookie", request.cookies.toString());

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  for (const cookie of renewed ?? []) response.cookies.set(cookie.name, cookie.value, cookie.options);
  if (sessionEnded) clearSession(response);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!brand|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
