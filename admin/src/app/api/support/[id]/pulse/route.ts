import { NextResponse, type NextRequest } from "next/server";
import { call } from "@/lib/api";

/** What the open conversation asks every few seconds: is the person typing, and how many messages are there. The backend decides who may. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ message: "Bad request" }, { status: 400 });
  const { status, data } = await call(`/admin/conversations/${id}/pulse`);
  return NextResponse.json(status === 200 ? data : { message: "Not available" }, { status: status === 200 ? 200 : status === 401 || status === 403 ? status : 502, headers: { "Cache-Control": "private, no-store" } });
}
