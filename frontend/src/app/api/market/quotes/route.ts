import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, firstForwardedIp } from "@/lib/backend";
import { ACCESS_COOKIE } from "@/lib/session-cookies";
import { quotesResponseSchema } from "@/lib/watchlist";

// The dashboard's watchlist asks this route for prices every few seconds. It adds the signed-in user's token from the
// httpOnly cookie and passes the request to the backend, which checks everything again.

const NO_STORE = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status: number) => NextResponse.json(body, { status, headers: NO_STORE });

export async function GET(request: NextRequest) {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return reply({ message: "Unauthorized" }, 401);

  const symbols = request.nextUrl.searchParams.get("symbols") ?? "";
  if (!/^[A-Za-z0-9]{3,20}(,[A-Za-z0-9]{3,20}){0,39}$/.test(symbols)) return reply({ message: "Invalid request" }, 400);

  const response = await backendFetch(`/market/quotes?${new URLSearchParams({ symbols })}`, { accessToken, clientIp: firstForwardedIp(request.headers.get("x-forwarded-for")) });
  if (response.status === 200) {
    const parsed = quotesResponseSchema.safeParse(response.data);
    return parsed.success ? reply(parsed.data, 200) : reply({ message: "Prices are not available right now." }, 502);
  }
  if (response.status === 401) return reply({ message: "Unauthorized" }, 401);
  if (response.status === 400) return reply({ message: "Invalid request" }, 400);
  if (response.status === 429) return reply({ message: "Too many requests. Wait a moment." }, 429);
  return reply({ message: "Prices are not available right now." }, 503);
}
