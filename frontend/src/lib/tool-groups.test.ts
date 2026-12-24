import { describe, expect, it } from "vitest";
import { drawingSchema } from "./drawings";
import { MAX_PINNED, TOOL_GROUPS, cleanToolPrefs, groupOf, readLastUsed, readPinned, shownTool, togglePinned } from "./tool-groups";

describe("TOOL_GROUPS", () => {
  const all = TOOL_GROUPS.flatMap((group) => group.tools);

  it("puts every tool in exactly one group, none twice", () => {
    expect(new Set(all).size).toBe(all.length);
    // every kind of drawing has a tool in some group (a new drawing kind must be given a group here), plus the eraser and zoom
    const kinds = drawingSchema.options.map((option) => option.shape.kind.value as string);
    expect([...all].sort()).toEqual([...kinds, "eraser", "zoom"].sort());
  });

  it("has a name for each group, and no empty group", () => {
    for (const group of TOOL_GROUPS) {
      expect(group.label.length).toBeGreaterThan(0);
      expect(group.tools.length).toBeGreaterThan(0);
    }
    expect(groupOf("fib-spiral")?.id).toBe("fibonacci");
    expect(groupOf("zoom")?.id).toBe("tools");
    expect(groupOf("cursor")).toBeUndefined();
  });
});

describe("readPinned", () => {
  it("keeps real tools, once each, up to the limit, and ignores anything else", () => {
    expect(readPinned(["trend-line", "ray"])).toEqual(["trend-line", "ray"]);
    expect(readPinned(["trend-line", "nope", 5, null, "trend-line", "ray"])).toEqual(["trend-line", "ray"]);
    expect(readPinned(TOOL_GROUPS.flatMap((g) => g.tools))).toHaveLength(MAX_PINNED);
  });

  it("copes with nothing saved and with damaged data", () => {
    for (const value of [null, undefined, "", "trend-line", {}, 5]) expect(readPinned(value)).toEqual([]);
  });
});

describe("readLastUsed", () => {
  it("keeps a tool only if it belongs to that group", () => {
    expect(readLastUsed({ lines: "ray", fibonacci: "fib-spiral" })).toEqual({ lines: "ray", fibonacci: "fib-spiral" });
    expect(readLastUsed({ lines: "fib-spiral", fibonacci: "nope", zones: "rectangle" })).toEqual({ zones: "rectangle" });
    for (const value of [null, undefined, "garbage", [], 7]) expect(readLastUsed(value)).toEqual({});
  });
});

describe("cleanToolPrefs", () => {
  it("makes whatever was saved safe to use", () => {
    expect(cleanToolPrefs({ pinned: ["ray", "nope"], last: { lines: "curve", tools: "ray" } })).toEqual({ pinned: ["ray"], last: { lines: "curve" } });
    for (const value of [null, undefined, "x", 3, {}, { pinned: 5, last: [] }]) expect(cleanToolPrefs(value)).toEqual({ pinned: [], last: {} });
  });
});

describe("shownTool", () => {
  const lines = TOOL_GROUPS[0]!;
  it("shows the tool in use, else the one used last, else the first", () => {
    expect(shownTool(lines, "curve", { lines: "ray" })).toBe("curve");
    expect(shownTool(lines, "cursor", { lines: "ray" })).toBe("ray");
    expect(shownTool(lines, "cursor", {})).toBe("horizontal-line");
    expect(shownTool(lines, "fib-spiral", { lines: "ray" })).toBe("ray"); // a tool from another group does not change this one
  });
});

describe("togglePinned", () => {
  it("pins, unpins, and stops at the limit", () => {
    expect(togglePinned([], "ray")).toEqual(["ray"]);
    expect(togglePinned(["ray", "curve"], "ray")).toEqual(["curve"]);
    const full = TOOL_GROUPS.flatMap((g) => g.tools).slice(0, MAX_PINNED);
    expect(togglePinned(full, "zoom")).toEqual(full);
  });
});
