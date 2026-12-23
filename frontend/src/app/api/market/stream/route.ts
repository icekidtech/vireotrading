import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { firstForwardedIp } from "@/lib/backend";
import { getConfig } from "@/lib/config";
import { ACCESS_COOKIE } from "@/lib/session-cookies";

// Live prices for the chart. The page opens this stream; it adds the signed-in user's token (kept in an httpOnly
// cookie, so the page's own scripts never hold it) and passes the backend's stream through. When the page goes away the
// request is cancelled, which closes the stream to the backend too.

const NO_STORE = { "Cache-Control": "private, no-store" };
const SYMBOL = /^[A-Za-z0-9]{3,20}$/;

function failure(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return failure("Unauthorized", 401);

  const symbol = request.nextUrl.searchParams.get("symbol") ?? "";
  if (!SYMBOL.test(symbol)) return failure("Invalid request", 400);

  const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}`, Accept: "text/event-stream" };
  const clientIp = firstForwardedIp(request.headers.get("x-forwarded-for"));
  if (clientIp) headers["X-Forwarded-For"] = clientIp;

  let upstream: Response;
  try {
    upstream = await fetch(new URL(`/market/stream?symbol=${encodeURIComponent(symbol)}`, getConfig().BACKEND_URL), {
      headers,
      cache: "no-store",
      redirect: "error",
      signal: request.signal,
    });
  } catch {
    return failure("Live prices are not available right now.", 503);
  }

  if (!upstream.ok || !upstream.body) {
    // Only a few outcomes are passed on, in our own words. A 4xx/5xx here also stops the browser from retrying.
    if (upstream.status === 401) return failure("Unauthorized", 401);
    if (upstream.status === 404) return failure("Unknown symbol", 404);
    if (upstream.status === 429) return failure("Too many open price streams. Close another tab and try again.", 429);
    return failure("Live prices are not available right now.", 503);
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      // no-transform: keep proxies and the server from compressing (and so buffering) the stream.
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
