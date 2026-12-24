import type { NextRequest } from "next/server";
import { z } from "zod";
import { updateDrawingSchema } from "@/lib/drawings";
import { forward, reply } from "@/lib/drawings-proxy";

type Context = { params: Promise<{ id: string }> };

async function idOf(context: Context): Promise<string | null> {
  const { id } = await context.params;
  return z.uuid().safeParse(id).success ? id : null; // only a real id ever reaches the backend's address
}

export async function PATCH(request: NextRequest, context: Context) {
  const id = await idOf(context);
  if (!id) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method: "PATCH", path: `/drawings/${id}`, schema: updateDrawingSchema });
}

export async function DELETE(request: NextRequest, context: Context) {
  const id = await idOf(context);
  if (!id) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method: "DELETE", path: `/drawings/${id}` });
}
