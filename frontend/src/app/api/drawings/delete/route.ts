import type { NextRequest } from "next/server";
import { deleteManySchema } from "@/lib/drawings";
import { forward } from "@/lib/drawings-proxy";

export function POST(request: NextRequest) {
  return forward(request, { method: "POST", path: "/drawings/delete", schema: deleteManySchema });
}
