import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { backendFetch, firstForwardedIp } from "@/lib/backend";
import { isSameOrigin, reply } from "@/lib/drawings-proxy";

// Open to anyone, like the contact form. The backend checks the answers again and limits how many one address sends.
const body = z.object({ answers: z.record(z.string(), z.union([z.string(), z.array(z.string()), z.number()])), website: z.string().max(200).optional() });

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return reply({ message: "Forbidden" }, 403);
  const parsed = body.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return reply({ message: "Invalid request" }, 400);
  const response = await backendFetch("/support/survey", { method: "POST", body: parsed.data, clientIp: firstForwardedIp(request.headers.get("x-forwarded-for")) });
  if (response.status === 204) return new NextResponse(null, { status: 204 });
  const status = response.status === 429 || response.status === 400 ? response.status : 503;
  return reply({ message: "Could not send your answers." }, status);
}
