import { describe, expect, it } from "vitest";
import { QUESTIONS } from "./survey";
import { answeredCount, compare, numbered, scaleAverage, sharedWithMajority, tally, wouldPay } from "./survey-stats";

const r = (id: string, createdAt: string, answers: Record<string, string | string[] | number>) => ({ id, createdAt, answers });
const q = (id: string) => QUESTIONS.find((x) => x.id === id)!;
const all = [
  r("a", "2026-01-02T00:00:00Z", { experience: "new", markets: ["gold", "forex"], "price-gap": "4", price: "free" }),
  r("b", "2026-01-01T00:00:00Z", { experience: "new", markets: ["gold"], "price-gap": "2", price: "5-15" }),
  r("c", "2026-01-03T00:00:00Z", { experience: "1-3", price: "under-5" }),
];

describe("survey statistics", () => {
  it("numbers responses by when they came in", () => {
    expect(numbered(all).map((x) => [x.id, x.number])).toEqual([["b", 1], ["a", 2], ["c", 3]]);
  });
  it("counts choices out of the people who answered", () => {
    const t = tally(all, q("markets"));
    expect(t.answered).toBe(2);
    expect(t.rows[0]).toMatchObject({ id: "gold", count: 2, percent: 100 });
    expect(tally(all, q("experience")).rows[0]).toMatchObject({ id: "new", percent: 67 });
  });
  it("works out the average scale answer and who would pay", () => {
    expect(scaleAverage(all, q("price-gap"))).toBe(3);
    expect(wouldPay(all)).toEqual({ percent: 67, of: 3 });
    expect(wouldPay([])).toBeNull();
  });
  it("counts the questions answered and compares one person with everyone", () => {
    expect(answeredCount(all[0])).toBe(4);
    expect(compare(all[2], all).find((c) => c.question.id === "experience")?.given).toEqual([{ id: "1-3", label: "1 to 3 years", percent: 33 }]);
    expect(sharedWithMajority(all[0], all)).toEqual({ shared: 3, of: 4 });
  });
});
