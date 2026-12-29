import { NextResponse, type NextRequest } from "next/server";
import { clearedSessionCookies } from "@/lib/session-cookies";

/** Clears a session the backend no longer accepts, then sends the visitor to sign in. */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/login", request.url));
  for (const cookie of clearedSessionCookies()) response.cookies.set(cookie.name, cookie.value, cookie.options);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
