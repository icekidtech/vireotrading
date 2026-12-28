import { NextResponse } from "next/server";
import { call } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { QUESTIONS } from "@/lib/survey";
import type { SurveyResponse } from "@/lib/types";

// The backend refuses anyone who is not an admin, so this answers only them.
export async function GET() {
  const { status, data } = await call("/admin/survey");
  if (status !== 200) return new NextResponse("Not available", { status });
  const { responses } = data as { responses: SurveyResponse[] };
  const rows = [["Sent (UTC)", ...QUESTIONS.map((q) => q.title)], ...responses.map((r) => [r.createdAt, ...QUESTIONS.map((q) => {
    const words = (id: unknown) => q.options?.find(([value]) => value === String(id))?.[1] ?? id;
    const answer = r.answers[q.id];
    return Array.isArray(answer) ? answer.map(words) : answer === undefined ? "" : words(answer);
  })])];
  return new NextResponse(toCsv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="vireo-survey.csv"', "Cache-Control": "private, no-store" } });
}
