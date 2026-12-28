import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { backendFetch, firstForwardedIp } from "@/lib/backend";
import { isSameOrigin, reply } from "@/lib/drawings-proxy";
import { contactSchema } from "@/lib/support";

// The one support route that needs no sign-in: the contact page is for anyone. The backend limits it per visitor.
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return reply({ message: "Forbidden" }, 403);
  const parsed = contactSchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return reply({ message: "Invalid request" }, 400);
  const response = await backendFetch("/support/contact", { method: "POST", body: parsed.data, clientIp: firstForwardedIp(request.headers.get("x-forwarded-for")) });
  if (response.status === 204) return new NextResponse(null, { status: 204 });
  const status = response.status === 429 || response.status === 400 ? response.status : 503;
  return reply({ message: "Could not send your message." }, status);
}
