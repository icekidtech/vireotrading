import { NextResponse } from "next/server";
import { call } from "@/lib/api";

/** The menu's numbers, for the menu to refresh itself. They are the ones /admin/me already works out for the signed-in admin. */
export async function GET() {
  const { status, data } = await call("/admin/me");
  const waiting = (data as { waiting?: { chats?: number; feedback?: number; contacts?: number } } | null)?.waiting;
  if (status !== 200 || !waiting) return NextResponse.json({ message: "Not available" }, { status: status === 401 || status === 403 ? status : 502, headers: { "Cache-Control": "private, no-store" } });
  return NextResponse.json({ "/support": waiting.chats ?? 0, "/feedback": waiting.feedback ?? 0, "/contacts": waiting.contacts ?? 0 }, { headers: { "Cache-Control": "private, no-store" } });
}
