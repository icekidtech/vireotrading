import type { NextRequest } from "next/server";
import { z } from "zod";
import { forward, reply } from "@/lib/drawings-proxy";
import { messageSchema } from "@/lib/support";

type Context = { params: Promise<{ userId: string }> };

async function handle(request: NextRequest, { params }: Context, method: "GET" | "POST") {
  const id = z.uuid().safeParse((await params).userId);
  if (!id.success) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method, path: `/support/inbox/${id.data}`, schema: method === "POST" ? messageSchema : undefined });
}

export const GET = (request: NextRequest, context: Context) => handle(request, context, "GET");
export const POST = (request: NextRequest, context: Context) => handle(request, context, "POST");
