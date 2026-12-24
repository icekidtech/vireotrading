import type { NextRequest } from "next/server";
import { z } from "zod";
import { forward, reply } from "@/lib/drawings-proxy";
import { updateIndicatorSchema } from "@/lib/indicators";

type Context = { params: Promise<{ id: string }> };
const MESSAGES = { 404: "Indicator not found" };

async function idOf(context: Context): Promise<string | null> {
  const { id } = await context.params;
  return z.uuid().safeParse(id).success ? id : null; // only a real id ever reaches the backend's address
}

export async function PATCH(request: NextRequest, context: Context) {
  const id = await idOf(context);
  if (!id) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method: "PATCH", path: `/indicators/${id}`, schema: updateIndicatorSchema, messages: MESSAGES });
}

export async function DELETE(request: NextRequest, context: Context) {
  const id = await idOf(context);
  if (!id) return reply({ message: "Invalid request" }, 400);
  return forward(request, { method: "DELETE", path: `/indicators/${id}`, messages: MESSAGES });
}
