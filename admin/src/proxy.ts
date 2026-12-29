import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, generateNonce } from "@/lib/csp";
import { SESSION_COOKIE } from "@/lib/session";

// Pages anyone can open: signing in, choosing or resetting a password from an emailed link, and the stop that clears a dead session.
const OPEN = ["/login", "/accept-invite", "/forgot-password", "/reset-password", "/session-ended"];

export function proxy(request: NextRequest) {
  const nonce = generateNonce();
  const csp = buildCsp(nonce, process.env.NODE_ENV === "development");
  const { pathname } = request.nextUrl;

  // Only a shortcut: every page and action asks the backend whether this session is still good and what it may do.
  if (!request.cookies.get(SESSION_COOKIE) && !OPEN.includes(pathname)) {
    // A page the browser asked for goes to sign-in; a data request from the page gets a plain answer it can act on.
    if (pathname.startsWith("/api/")) return NextResponse.json({ message: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.png|vireo-mark.png).*)"] };
