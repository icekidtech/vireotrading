import type { NextRequest } from "next/server";
import { forward } from "@/lib/drawings-proxy";
import { messageSchema } from "@/lib/support";

export function GET(request: NextRequest) {
  return forward(request, { method: "GET", path: "/support/messages" });
}

export function POST(request: NextRequest) {
  return forward(request, { method: "POST", path: "/support/messages", schema: messageSchema });
}
