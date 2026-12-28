// When the chart's helper may ask how a tool went. The point of these rules is that it rarely does.

/** A tool has to have been used this many times: a first try is too early to have an opinion. */
export const USES_BEFORE_ASKING = 2;
/** At most one question in this long, whatever tools are used. */
export const GAP_MS = 24 * 60 * 60 * 1000;

export interface PromptState {
  uses: Record<string, number>;
  /** Tools already asked about. A question counts even when it was ignored. */
  asked: string[];
  lastAskedAt: number;
  /** "Don't ask again". */
  off: boolean;
}

export const FRESH: PromptState = { uses: {}, asked: [], lastAskedAt: 0, off: false };
const KEY = "vireo.tool-feedback";

export const recordUse = (state: PromptState, tool: string): PromptState => ({ ...state, uses: { ...state.uses, [tool]: (state.uses[tool] ?? 0) + 1 } });

export const shouldAsk = (state: PromptState, tool: string, now: number): boolean =>
  !state.off && (state.uses[tool] ?? 0) >= USES_BEFORE_ASKING && !state.asked.includes(tool) && now - state.lastAskedAt >= GAP_MS;

export const markAsked = (state: PromptState, tool: string, now: number): PromptState => ({ ...state, asked: [...state.asked, tool], lastAskedAt: now });

/** Kept in this browser. Without storage nothing is remembered, so the helper stays quiet. */
export function readState(): PromptState {
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored ? { ...FRESH, ...(JSON.parse(stored) as Partial<PromptState>) } : FRESH;
  } catch {
    return { ...FRESH, off: true };
  }
}

export function writeState(state: PromptState): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage switched off: readState answers "off" then.
  }
}

/** How the chart says a tool was just used, without every tool having to know who is listening. */
export const TOOL_USED = "vireo:tool-used";
export function noteToolUse(tool: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(TOOL_USED, { detail: tool }));
}
