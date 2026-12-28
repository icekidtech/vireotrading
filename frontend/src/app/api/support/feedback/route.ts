import type { NextRequest } from "next/server";
import { forward } from "@/lib/drawings-proxy";
import { feedbackSchema } from "@/lib/support";

export function POST(request: NextRequest) {
  return forward(request, { method: "POST", path: "/support/feedback", schema: feedbackSchema });
}
