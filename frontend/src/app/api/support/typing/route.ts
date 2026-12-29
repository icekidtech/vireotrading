import type { NextRequest } from "next/server";
import { z } from "zod";
import { forward } from "@/lib/drawings-proxy";

/** The chat page reports that the person is typing, so the team can see it. Carries nothing. */
export function POST(request: NextRequest) {
  return forward(request, { method: "POST", path: "/support/typing", schema: z.object({}) });
}
