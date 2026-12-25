import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, firstForwardedIp } from "@/lib/backend";
import { newsQuerySchema, newsResponseSchema } from "@/lib/news";
import { ACCESS_COOKIE } from "@/lib/session-cookies";

// The news page asks this route for more headlines (a filter, a search, "load more"). It adds the signed-in user's token
// from the httpOnly cookie and passes the request to the backend, which checks everything again.

const NO_STORE = { "Cache-Control": "private, no-store" };

const reply = (body: unknown, status: number) => NextResponse.json(body, { status, headers: NO_STORE });

export async function GET(request: NextRequest) {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return reply({ message: "Unauthorized" }, 401);

  const query = newsQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return reply({ message: "Invalid request" }, 400);

  const params = new URLSearchParams({ limit: String(query.data.limit) });
  for (const key of ["currency", "market", "source", "q"] as const) if (query.data[key]) params.set(key, query.data[key]);
  if (query.data.before !== undefined) params.set("before", String(query.data.before));

  const response = await backendFetch(`/news?${params}`, { accessToken, clientIp: firstForwardedIp(request.headers.get("x-forwarded-for")) });
  if (response.status === 200) {
    const parsed = newsResponseSchema.safeParse(response.data);
    return parsed.success ? reply(parsed.data, 200) : reply({ message: "News is not available right now." }, 502);
  }
  if (response.status === 401) return reply({ message: "Unauthorized" }, 401);
  if (response.status === 400) return reply({ message: "Invalid request" }, 400);
  if (response.status === 429) return reply({ message: "Too many requests. Wait a moment." }, 429);
  return reply({ message: "News is not available right now." }, 503);
}
