import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import type { ZodType } from "zod";
import { backendFetch, firstForwardedIp } from "./backend";
import { ACCESS_COOKIE } from "./session-cookies";

// Shared by the drawing routes. They add the signed-in user's token (kept in an httpOnly cookie) to a request the page
// makes, check it came from the app's own pages, and pass it to the backend, which checks everything again.

const NO_STORE = { "Cache-Control": "private, no-store" };

export function reply(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** Changes must come from a page of this app. The cookies are SameSite=Lax, and this is a second, independent check. */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false; // the app's own requests always carry one
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return host !== null && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export interface ForwardOptions {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  /** For POST and PATCH: the shape the body must have. */
  schema?: ZodType;
  /** Wording for answers that mean something particular here (the limit reached, not found), instead of the drawings wording. */
  messages?: Partial<Record<number, string>>;
  timeoutMs?: number;
}

/** Messages in the app's own words for what the backend can answer. Nothing the backend said is repeated. */
const FAILURES: Record<number, string> = {
  401: "Unauthorized",
  404: "Drawing not found",
  409: "You've reached the drawing limit for this market. Delete some to add more.",
  429: "Too many requests. Wait a moment.",
};

export async function forward(request: NextRequest, { method, path, schema, messages, timeoutMs }: ForwardOptions): Promise<NextResponse> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return reply({ message: "Unauthorized" }, 401);

  let body: unknown;
  if (method !== "GET") {
    if (!isSameOrigin(request)) return reply({ message: "Forbidden" }, 403);
    if (method !== "DELETE") {
      if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({ message: "Invalid request" }, 400);
      const parsed = schema?.safeParse(await request.json().catch(() => undefined));
      if (!parsed?.success) return reply({ message: "Invalid request" }, 400);
      body = parsed.data;
    }
  }

  const response = await backendFetch(path, { method, body, accessToken, timeoutMs, clientIp: firstForwardedIp(request.headers.get("x-forwarded-for")) });

  if (response.status >= 200 && response.status < 300) {
    return response.status === 204 ? new NextResponse(null, { status: 204, headers: NO_STORE }) : reply(response.data, response.status);
  }
  if (response.status === 400) return reply({ message: "Invalid request" }, 400);
  const message = messages?.[response.status] ?? FAILURES[response.status];
  return message ? reply({ message }, response.status) : reply({ message: "Drawings are not available right now." }, 503);
}
