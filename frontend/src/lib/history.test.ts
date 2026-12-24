import { describe, expect, it } from "vitest";
import { DEFAULT_STYLE, type Drawing } from "./drawings";
import { History, HISTORY_LIMIT, type Action } from "./history";

const drawing = (n: number): Drawing => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, symbol: "XAUUSD", kind: "horizontal-line", data: { price: n }, style: DEFAULT_STYLE });
const create = (n: number): Action => ({ type: "create", drawing: drawing(n) });

describe("History", () => {
  it("starts with nothing to undo or redo", () => {
    const history = new History();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.takeUndo()).toBeUndefined();
    expect(history.takeRedo()).toBeUndefined();
  });

  it("takes changes back newest first, and does them again oldest first", () => {
    const history = new History();
    const [a, b, c] = [create(1), create(2), create(3)];
    for (const action of [a, b, c]) history.record(action);
    expect(history.takeUndo()).toBe(c);
    expect(history.takeUndo()).toBe(b);
    expect(history.canRedo).toBe(true);
    expect(history.takeRedo()).toBe(b);
    expect(history.takeRedo()).toBe(c);
    expect(history.takeRedo()).toBeUndefined();
    expect(history.takeUndo()).toBe(c);
  });

  it("forgets what could be redone when something new is done", () => {
    const history = new History();
    history.record(create(1));
    history.record(create(2));
    history.takeUndo();
    expect(history.canRedo).toBe(true);
    history.record(create(3));
    expect(history.canRedo).toBe(false);
  });

  it("keeps only the latest changes", () => {
    const history = new History();
    for (let n = 1; n <= HISTORY_LIMIT + 20; n++) history.record(create(n));
    let count = 0;
    let last: Action | undefined;
    for (let action = history.takeUndo(); action; action = history.takeUndo()) {
      count++;
      last = action;
    }
    expect(count).toBe(HISTORY_LIMIT);
    expect(last).toEqual(create(21)); // the oldest 20 are gone
  });

  it("can be cleared", () => {
    const history = new History();
    history.record(create(1));
    history.takeUndo();
    history.clear();
    expect(history.canUndo || history.canRedo).toBe(false);
  });
});
