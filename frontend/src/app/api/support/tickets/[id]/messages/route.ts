import type { NextRequest } from "next/server";
import { forward, reply } from "@/lib/drawings-proxy";
import { idSchema, messageSchema } from "@/lib/support";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return reply({ message: "Invalid request" }, 400);
  return forward(request, {
    method: "POST",
    path: `/support/tickets/${id}/messages`,
    schema: messageSchema,
    messages: { 404: "Ticket not found", 409: "This ticket is solved. Open a new ticket if you need more help.", 429: "That is a lot at once. Try again in a while." },
  });
}
