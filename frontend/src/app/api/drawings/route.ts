import type { NextRequest } from "next/server";
import { createDrawingSchema } from "@/lib/drawings";
import { forward, reply } from "@/lib/drawings-proxy";

const SYMBOL = /^[A-Za-z0-9]{3,20}$/;

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "";
  if (!SYMBOL.test(symbol)) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method: "GET", path: `/drawings?symbol=${encodeURIComponent(symbol)}` });
}

export function POST(request: NextRequest) {
  return forward(request, { method: "POST", path: "/drawings", schema: createDrawingSchema });
}
