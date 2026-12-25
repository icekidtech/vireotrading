import { describe, expect, it } from "vitest";
import { bookmarkIdsSchema, featured, filterPlaybooks, marketsText, NO_FILTERS, playbookDetailSchema, playbookListSchema, timeframesText, type PlaybookSummary } from "./playbooks";

const make = (id: string, extra: Partial<PlaybookSummary> = {}): PlaybookSummary => ({
  id,
  title: `Title of ${id}`,
  summary: `About ${id}`,
  level: "beginner",
  style: "trend",
  direction: "both",
  markets: ["forex", "crypto"],
  timeframes: ["1h", "4h"],
  author: { name: "Vireo Learning", kind: "house" },
  ...extra,
});

const list = [make("alpha"), make("bravo", { level: "advanced", style: "breakout", markets: ["metal"], timeframes: ["15m"] }), make("charlie", { style: "pullback", summary: "Uses a moving average" })];

describe("filterPlaybooks", () => {
  it("returns everything with no filter", () => {
    expect(filterPlaybooks(list, NO_FILTERS, [])).toHaveLength(3);
  });

  it("applies each filter, and all of them together", () => {
    expect(filterPlaybooks(list, { ...NO_FILTERS, level: "advanced" }, []).map((p) => p.id)).toEqual(["bravo"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, style: "pullback" }, []).map((p) => p.id)).toEqual(["charlie"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, market: "metal" }, []).map((p) => p.id)).toEqual(["bravo"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, timeframe: "15m" }, []).map((p) => p.id)).toEqual(["bravo"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, level: "beginner", market: "forex" }, []).map((p) => p.id)).toEqual(["alpha", "charlie"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, level: "advanced", market: "forex" }, [])).toEqual([]);
  });

  it("searches the title, the summary, the style and the level, ignoring case and spaces at the ends", () => {
    expect(filterPlaybooks(list, { ...NO_FILTERS, q: "  MOVING average " }, []).map((p) => p.id)).toEqual(["charlie"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, q: "breakout" }, []).map((p) => p.id)).toEqual(["bravo"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, q: "advanced" }, []).map((p) => p.id)).toEqual(["bravo"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, q: "nothing" }, [])).toEqual([]);
  });

  it("shows only the saved ones when asked", () => {
    expect(filterPlaybooks(list, { ...NO_FILTERS, savedOnly: true }, ["charlie"]).map((p) => p.id)).toEqual(["charlie"]);
    expect(filterPlaybooks(list, { ...NO_FILTERS, savedOnly: true }, [])).toEqual([]);
  });
});

describe("text helpers", () => {
  it("makes short phrases of lists", () => {
    expect(timeframesText(["1h"])).toBe("1h");
    expect(timeframesText(["15m", "1h", "4h"])).toBe("15m, 1h and 4h");
    expect(marketsText(["forex", "metal", "crypto"])).toBe("All markets");
    expect(marketsText(["forex", "crypto"])).toBe("Forex and Crypto");
    expect(marketsText(["metal"])).toBe("Metals");
  });

  it("features the saved ones first, then the others, up to three", () => {
    const five = ["a1", "b2", "c3", "d4", "e5"].map((id) => make(id));
    expect(featured(five, []).map((p) => p.id)).toEqual(["a1", "b2", "c3"]);
    expect(featured(five, ["e5", "d4"]).map((p) => p.id)).toEqual(["d4", "e5", "a1"]);
  });
});

describe("schemas", () => {
  it("accept what the backend sends and refuse a link that is not a web address", () => {
    expect(playbookListSchema.parse({ playbooks: [make("alpha")], disclaimer: "x" }).playbooks).toHaveLength(1);
    expect(playbookListSchema.safeParse({ playbooks: [make("alpha", { author: { name: "X", kind: "contributor", profileUrl: "javascript:alert(1)" } })], disclaimer: "x" }).success).toBe(false);
    expect(playbookDetailSchema.safeParse({ playbook: make("alpha"), disclaimer: "x" }).success).toBe(false); // the full text is missing
    expect(bookmarkIdsSchema.safeParse(["alpha", "Bad ID"]).success).toBe(false);
  });
});
