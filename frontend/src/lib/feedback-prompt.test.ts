import { describe, expect, it } from "vitest";
import { FRESH, GAP_MS, markAsked, recordUse, shouldAsk } from "./feedback-prompt";

const used = (tool: string, times: number) => Array.from({ length: times }).reduce<typeof FRESH>((state) => recordUse(state, tool), FRESH);
const NOW = 10 * GAP_MS;

describe("when the helper asks about a tool", () => {
  it("waits for a second use", () => {
    expect(shouldAsk(used("rectangle", 1), "rectangle", NOW)).toBe(false);
    expect(shouldAsk(used("rectangle", 2), "rectangle", NOW)).toBe(true);
  });

  it("never asks twice about the same tool", () => {
    const asked = markAsked(used("rectangle", 2), "rectangle", NOW);
    expect(shouldAsk(asked, "rectangle", NOW + 30 * GAP_MS)).toBe(false);
  });

  it("asks at most once a day, whatever the tool", () => {
    const asked = markAsked(recordUse(recordUse(used("ray", 2), "curve"), "curve"), "ray", NOW);
    expect(shouldAsk(asked, "curve", NOW + GAP_MS - 1)).toBe(false);
    expect(shouldAsk(asked, "curve", NOW + GAP_MS)).toBe(true);
  });

  it("stays quiet after being told to", () => {
    expect(shouldAsk({ ...used("ray", 5), off: true }, "ray", NOW)).toBe(false);
  });
});
