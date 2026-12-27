import { describe, expect, it } from "vitest";
import { markDrawing, type Mark } from "./ai";
import { createDrawingSchema } from "./drawings";

const ids = { id: "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01", symbol: "BTCUSD" };
const mark = (kind: Mark["kind"]): Mark => ({ kind, startTime: 1_700_000_000, startPrice: 100, endTime: 1_700_003_600, endPrice: 110, bias: "none", reason: "x" });

describe("an AI mark", () => {
  it("of every kind becomes a drawing the server accepts", () => {
    for (const kind of ["fvg", "breaker-block", "rectangle", "trend-line", "horizontal-line", "fib-retracement"] as const) {
      const drawing = markDrawing(mark(kind), ids);
      expect(drawing?.kind).toBe(kind);
      expect(createDrawingSchema.safeParse(drawing).success).toBe(true);
    }
  });

  it("that cannot be drawn is left out", () => {
    expect(markDrawing({ ...mark("trend-line"), startPrice: -1 }, ids)).toBeNull();
  });
});
