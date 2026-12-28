import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("survey export", () => {
  it("quotes cells and disarms formulas", () => {
    expect(toCsv([['say "hi"', ["a", "b"], "=HYPERLINK(1)", 4]])).toBe(`"say ""hi""","a; b","'=HYPERLINK(1)","4"`);
  });
});
