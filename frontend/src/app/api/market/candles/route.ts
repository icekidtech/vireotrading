import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, firstForwardedIp } from "@/lib/backend";
import { candlesQuerySchema, candlesResponseSchema } from "@/lib/market";
import { ACCESS_COOKIE } from "@/lib/session-cookies";

// The chart page asks this route for candles. It adds the signed-in user's token (kept in an httpOnly
// cookie, so the page's own scripts never hold it) and passes the request to the backend, which checks
// everything again. Only the fields the chart needs are passed back.

const NO_STORE = { "Cache-Control": "private, no-store" };

function reply(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return reply({ message: "Unauthorized" }, 401);

  const query = candlesQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return reply({ message: "Invalid request" }, 400);

  const params = new URLSearchParams({ symbol: query.data.symbol, timeframe: query.data.timeframe, limit: String(query.data.limit) });
  if (query.data.before !== undefined) params.set("before", String(query.data.before));

  const response = await backendFetch(`/market/candles?${params}`, {
    accessToken,
    clientIp: firstForwardedIp(request.headers.get("x-forwarded-for")),
  });

  if (response.status === 200) {
    const parsed = candlesResponseSchema.safeParse(response.data);
    return parsed.success ? reply(parsed.data, 200) : reply({ message: "Market data is not available right now." }, 502);
  }
  // Only a few outcomes are passed on, in our own words: nothing the backend or a provider said reaches the page.
  if (response.status === 401) return reply({ message: "Unauthorized" }, 401);
  if (response.status === 404) return reply({ message: "Unknown symbol" }, 404);
  if (response.status === 400) return reply({ message: "Invalid request" }, 400);
  if (response.status === 429) return reply({ message: "Too many requests. Wait a moment." }, 429);
  return reply({ message: "Market data is not available right now." }, 503);
}
