import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, firstForwardedIp } from "@/lib/backend";
import { buildCsp, generateNonce } from "@/lib/csp";
import { ACCESS_COOKIE, parseTokenPair, REFRESH_COOKIE, sessionCookies } from "@/lib/session";

// One refresh token may be spent once, and a page load can send several requests together: they share the call.
const refreshing = new Map<string, Promise<ReturnType<typeof parseTokenPair>>>();

function refresh(token: string, clientIp?: string) {
  let pending = refreshing.get(token);
  if (!pending) {
    pending = backendFetch("/auth/refresh", { method: "POST", body: { refreshToken: token }, clientIp }).then((r) => (r.status === 200 ? parseTokenPair(r.data) : null));
    refreshing.set(token, pending);
    setTimeout(() => refreshing.delete(token), 20_000);
  }
  return pending;
}

export async function proxy(request: NextRequest) {
  const nonce = generateNonce();
  const csp = buildCsp(nonce, process.env.NODE_ENV === "development");
  const { pathname } = request.nextUrl;

  let renewed: ReturnType<typeof sessionCookies> = [];
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!request.cookies.get(ACCESS_COOKIE) && refreshToken) {
    const tokens = await refresh(refreshToken, firstForwardedIp(request.headers.get("x-forwarded-for")));
    if (tokens) renewed = sessionCookies(tokens);
    for (const cookie of renewed) request.cookies.set(cookie.name, cookie.value);
  }

  // Only a shortcut: every page and action asks the backend whether this is an admin.
  if (!request.cookies.get(ACCESS_COOKIE) && pathname !== "/login" && pathname !== "/session-ended") {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  requestHeaders.set("cookie", request.cookies.toString());
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  for (const cookie of renewed) response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.png|vireo-mark.png).*)"] };
