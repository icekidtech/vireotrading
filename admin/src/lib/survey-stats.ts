import { QUESTIONS, type Question } from "@/lib/survey";
import type { SurveyResponse } from "@/lib/types";

/** A response with its place in the order they came in (the first one is #1). The survey is anonymous, so this number is its only name. */
export type Numbered = SurveyResponse & { number: number };

export function numbered(responses: SurveyResponse[]): Numbered[] {
  return [...responses].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((r, i) => ({ ...r, number: i + 1 }));
}

/** What the person picked for a question, as a list (one answer is a list of one); empty when they skipped it. */
export function picked(response: SurveyResponse, question: Question): string[] {
  const raw = response.answers[question.id];
  if (raw === undefined || raw === null) return [];
  const list = (Array.isArray(raw) ? raw : [raw]).map((v) => String(v).trim()).filter(Boolean);
  return list;
}

export const answeredCount = (response: SurveyResponse) => QUESTIONS.filter((q) => picked(response, q).length > 0).length;

export const labelOf = (question: Question, id: string) => question.options?.find(([value]) => value === id)?.[1] ?? id;

export interface Tally {
  id: string;
  label: string;
  count: number;
  /** Share of the people who answered this question (0–100). */
  percent: number;
}

/** How often each choice was picked, most common first, out of the people who answered the question. */
export function tally(responses: SurveyResponse[], question: Question): { answered: number; rows: Tally[] } {
  const answers = responses.map((r) => picked(r, question)).filter((a) => a.length > 0);
  const rows = (question.options ?? []).map(([id, label]) => {
    const count = answers.filter((a) => a.includes(id)).length;
    return { id, label, count, percent: answers.length ? Math.round((count / answers.length) * 100) : 0 };
  });
  return { answered: answers.length, rows: rows.sort((a, b) => b.count - a.count) };
}

export const topChoice = (responses: SurveyResponse[], questionId: string): Tally | null => {
  const question = QUESTIONS.find((q) => q.id === questionId);
  if (!question) return null;
  const best = tally(responses, question).rows[0];
  return best && best.count > 0 ? best : null;
};

/** Mean of a scale question (1–5), or null when nobody answered it. */
export function scaleAverage(responses: SurveyResponse[], question: Question): number | null {
  const values = responses.map((r) => Number(picked(r, question)[0])).filter((v) => Number.isFinite(v) && v > 0);
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

/** Share (0–100) of those who answered the price question who would pay something. */
export function wouldPay(responses: SurveyResponse[]): { percent: number; of: number } | null {
  const question = QUESTIONS.find((q) => q.id === "price");
  if (!question) return null;
  const { answered, rows } = tally(responses, question);
  if (!answered) return null;
  const free = rows.find((r) => r.id === "free")?.count ?? 0;
  return { percent: Math.round(((answered - free) / answered) * 100), of: answered };
}

export interface Comparison {
  question: Question;
  /** What this person answered, as words. */
  given: { id: string; label: string; percent: number }[];
  answered: number;
}

/** For every choice question: how common each of this person's answers is among everyone who answered it. */
export function compare(response: SurveyResponse, all: SurveyResponse[]): Comparison[] {
  return QUESTIONS.filter((q) => q.type !== "text").map((question) => {
    const { answered, rows } = tally(all, question);
    const given = picked(response, question).map((id) => ({ id, label: labelOf(question, id), percent: rows.find((r) => r.id === id)?.percent ?? 0 }));
    return { question, given, answered };
  });
}

/** Questions where this person's answer is the most common one (for several choices: where they picked the top one). */
export function sharedWithMajority(response: SurveyResponse, all: SurveyResponse[]): { shared: number; of: number } {
  let shared = 0;
  let of = 0;
  for (const question of QUESTIONS.filter((q) => q.type !== "text")) {
    const mine = picked(response, question);
    if (!mine.length) continue;
    of += 1;
    const top = tally(all, question).rows[0];
    if (top && top.count > 0 && mine.includes(top.id)) shared += 1;
  }
  return { shared, of };
}

/** How many responses came in during the last seven days. */
export const inLastWeek = (responses: SurveyResponse[], now = Date.now()) => responses.filter((r) => new Date(r.createdAt).getTime() >= now - 7 * 24 * 60 * 60 * 1000).length;
