import type { DrawingKind } from "./drawings";

/** A tool that is picked from the rail (the cursor is always shown on its own). */
export type ToolId = DrawingKind | "eraser" | "zoom";

export interface ToolGroup {
  id: string;
  label: string;
  tools: readonly ToolId[];
}

/** How the tools are grouped in the rail: each group is one button that remembers the tool you used last. */
export const TOOL_GROUPS: readonly ToolGroup[] = [
  { id: "lines", label: "Lines", tools: ["horizontal-line", "trend-line", "ray", "extended-line", "vertical-line", "curve"] },
  { id: "fibonacci", label: "Fibonacci", tools: ["fib-retracement", "fib-extension", "fib-channel", "fib-fan", "fib-time-zones", "fib-circles", "fib-spiral"] },
  { id: "zones", label: "Zones and boxes", tools: ["rectangle", "fvg", "breaker-block"] },
  { id: "positions", label: "Positions", tools: ["long-position", "short-position"] },
  { id: "tools", label: "Tools", tools: ["eraser", "zoom"] },
];

const ALL_TOOLS: readonly ToolId[] = TOOL_GROUPS.flatMap((group) => group.tools);
const isToolId = (value: unknown): value is ToolId => typeof value === "string" && (ALL_TOOLS as readonly string[]).includes(value);

/** The group a tool is in. */
export const groupOf = (tool: string): ToolGroup | undefined => TOOL_GROUPS.find((group) => (group.tools as readonly string[]).includes(tool));

/** How many tools can be pinned to the top of the rail. */
export const MAX_PINNED = 8;

/** The tools pinned to the rail, from what was stored: only real tools, once each, up to the limit. Anything else is ignored. */
export function readPinned(raw: string | null): ToolId[] {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter(isToolId))].slice(0, MAX_PINNED);
  } catch {
    return [];
  }
}

/** The tool last used in each group, from what was stored: only a tool that really is in that group counts. */
export function readLastUsed(raw: string | null): Record<string, ToolId> {
  try {
    const value: unknown = raw ? JSON.parse(raw) : {};
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    const out: Record<string, ToolId> = {};
    for (const group of TOOL_GROUPS) {
      const picked = (value as Record<string, unknown>)[group.id];
      if (isToolId(picked) && group.tools.includes(picked)) out[group.id] = picked;
    }
    return out;
  } catch {
    return {};
  }
}

/** The tool a group's button shows: the one in use, else the one used last, else the first. */
export function shownTool(group: ToolGroup, active: string, lastUsed: Record<string, ToolId>): ToolId {
  const current = group.tools.find((tool) => tool === active);
  return current ?? lastUsed[group.id] ?? group.tools[0]!;
}

/** Pins a tool, or unpins it if it was pinned. A pinned tool stays in its group too. */
export function togglePinned(pinned: readonly ToolId[], tool: ToolId): ToolId[] {
  if (pinned.includes(tool)) return pinned.filter((id) => id !== tool);
  return pinned.length >= MAX_PINNED ? [...pinned] : [...pinned, tool];
}
