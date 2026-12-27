import type { NextRequest } from "next/server";
import { askSchema } from "@/lib/ai";
import { forward } from "@/lib/drawings-proxy";

export function POST(request: NextRequest) {
  return forward(request, {
    method: "POST",
    path: "/ai/marks",
    schema: askSchema,
    // A model can take a while to answer.
    timeoutMs: 90_000,
    messages: { 429: "Too many AI requests. Wait a minute and try again.", 503: "The AI could not answer just now. Please try again shortly." },
  });
}
