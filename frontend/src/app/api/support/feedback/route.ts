import type { NextRequest } from "next/server";
import { forward } from "@/lib/drawings-proxy";
import { feedbackSchema } from "@/lib/support";

/** What the person has sent as feedback, with the team's answers. */
export function GET(request: NextRequest) {
  return forward(request, { method: "GET", path: "/support/feedback" });
}

export function POST(request: NextRequest) {
  return forward(request, { method: "POST", path: "/support/feedback", schema: feedbackSchema });
}
