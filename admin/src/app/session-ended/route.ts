import { NextResponse, type NextRequest } from "next/server";
import { clearedSessionCookie } from "@/lib/session";

// A page cannot remove cookies while it renders, so it sends a dead session here.
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/login", request.url));
  const cleared = clearedSessionCookie();
  response.cookies.set(cleared.name, cleared.value, cleared.options);
  return response;
}
