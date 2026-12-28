import { describe, expect, it } from "vitest";
import { QUESTIONS, questionsFor, toggle, toSubmit } from "./survey";

describe("the trader survey", () => {
  it("asks about linking an account only of those who want to", () => {
    const ids = (connect: string) => questionsFor({ connect }).map((q) => q.id);
    expect(ids("see")).toContain("trust");
    expect(ids("trade")).toContain("price-gap");
    expect(ids("analysis")).not.toContain("trust");
  });

  it("holds a pick-many question to its limit", () => {
    expect(toggle(["a", "b"], "c", 2)).toEqual(["a", "b"]);
    expect(toggle(["a", "b"], "a", 2)).toEqual(["b"]);
  });

  it("sends only what was answered and still applies", () => {
    expect(toSubmit({ connect: "analysis", trust: "never", wish: "  ", markets: [], experience: "new" })).toEqual({ connect: "analysis", experience: "new" });
  });

  it("uses ids the server accepts, each once", () => {
    const ids = QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z-]{2,30}$/);
  });
});
