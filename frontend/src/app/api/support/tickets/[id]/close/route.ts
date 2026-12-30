import type { NextRequest } from "next/server";
import { z } from "zod";
import { forward, reply } from "@/lib/drawings-proxy";
import { idSchema } from "@/lib/support";

/** "It is solved": moves the ticket to the person's past tickets. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method: "POST", path: `/support/tickets/${id}/close`, schema: z.object({}), messages: { 404: "Ticket not found" } });
}
