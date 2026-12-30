import type { NextRequest } from "next/server";
import { forward } from "@/lib/drawings-proxy";
import { createTicketSchema } from "@/lib/support";

const WORDS = { 409: "You already have 5 open tickets. Mark one as solved, or wait for an answer, before opening another.", 429: "That is a lot at once. Try again in a while." };

export function GET(request: NextRequest) {
  return forward(request, { method: "GET", path: "/support/tickets" });
}

export function POST(request: NextRequest) {
  return forward(request, { method: "POST", path: "/support/tickets", schema: createTicketSchema, messages: WORDS });
}
