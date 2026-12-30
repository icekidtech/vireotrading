import type { NextRequest } from "next/server";
import { forward, reply } from "@/lib/drawings-proxy";
import { idSchema } from "@/lib/support";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method: "GET", path: `/support/tickets/${id}`, messages: { 404: "Ticket not found" } });
}
