import type { NextRequest } from "next/server";
import { z } from "zod";
import { forward, reply } from "@/lib/drawings-proxy";
import { idSchema } from "@/lib/support";

/** The ticket page reports that the person is typing, so the team can see it. Carries nothing. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method: "POST", path: `/support/tickets/${id}/typing`, schema: z.object({}) });
}
