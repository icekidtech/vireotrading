import { NextResponse, type NextRequest } from "next/server";
import { call } from "@/lib/api";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

/** The live feed for the overview page's updates. The backend decides who may see it; this only passes the question on. */
export async function GET(request: NextRequest) {
  const after = request.nextUrl.searchParams.get("after");
  if (after !== null && !ISO.test(after)) return NextResponse.json({ message: "Bad request" }, { status: 400 });
  const { status, data } = await call(`/admin/live${after ? `?after=${encodeURIComponent(after)}` : ""}`);
  return NextResponse.json(status === 200 ? data : { message: "Not available" }, { status: status === 200 ? 200 : status === 401 || status === 403 ? status : 502, headers: { "Cache-Control": "private, no-store" } });
}
