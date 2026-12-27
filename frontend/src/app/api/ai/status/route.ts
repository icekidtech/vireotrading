import type { NextRequest } from "next/server";
import { forward } from "@/lib/drawings-proxy";

export function GET(request: NextRequest) {
  return forward(request, { method: "GET", path: "/ai/status" });
}
