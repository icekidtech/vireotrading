import type { Drawing, DrawingStyle } from "./drawings";

/** One change the person made, with what is needed to take it back and to do it again. */
export type Action =
  | { type: "create"; drawing: Drawing }
  | { type: "delete"; drawings: Drawing[] }
  /** A change of data, which may come with a change of look at the same moment (a gap switched from bullish to bearish). */
  | { type: "data"; id: string; before: Drawing["data"]; after: Drawing["data"]; styleBefore?: DrawingStyle; styleAfter?: DrawingStyle }
  | { type: "style"; id: string; before: DrawingStyle; after: DrawingStyle };

/** How many changes can be taken back. */
export const HISTORY_LIMIT = 100;

/** What can be undone and redone, in order. A new change ends the redo trail, as in every editor. */
export class History {
  private done: Action[] = [];
  private undone: Action[] = [];

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  record(action: Action): void {
    this.done.push(action);
    if (this.done.length > HISTORY_LIMIT) this.done.shift();
    this.undone = [];
  }

  /** The change to take back now (it moves to the redo trail), or undefined. */
  takeUndo(): Action | undefined {
    const action = this.done.pop();
    if (action) this.undone.push(action);
    return action;
  }

  /** The change to do again now (it moves back to the undo trail), or undefined. */
  takeRedo(): Action | undefined {
    const action = this.undone.pop();
    if (action) this.done.push(action);
    return action;
  }

  clear(): void {
    this.done = [];
    this.undone = [];
  }
}
