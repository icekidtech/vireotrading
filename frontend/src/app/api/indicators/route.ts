import type { NextRequest } from "next/server";
import { forward } from "@/lib/drawings-proxy";
import { createIndicatorSchema } from "@/lib/indicators";

const MESSAGES = { 409: "You can have up to 20 indicators. Remove some to add more.", 404: "Indicator not found" };

export function GET(request: NextRequest) {
  return forward(request, { method: "GET", path: "/indicators", messages: MESSAGES });
}

export function POST(request: NextRequest) {
  return forward(request, { method: "POST", path: "/indicators", schema: createIndicatorSchema, messages: MESSAGES });
}
