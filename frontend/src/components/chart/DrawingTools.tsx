"use client";

import { formatPrice } from "@/lib/precision";
import { isThreePoint, type Bias, BOX_NAMES, DEFAULT_FILL_OPACITY, isBoxDrawing, DRAWING_COLORS, FIB_CHANNEL_LEVELS, FIB_CIRCLE_LEVELS, FIB_EXTENSION_LEVELS, FIB_FAN_LEVELS, FIB_LEVELS, FIB_TIME_ZONE_NUMBERS, LINE_STYLES, LINE_WIDTHS, type Drawing, type DrawingStyle } from "@/lib/drawings";
import { memo, useEffect, useRef, useState } from "react";
import { FIB_COLORS } from "./fib";
import type { IndicatorsApi } from "./useIndicators";
import { groupOf, MAX_PINNED, shownTool, TOOL_GROUPS, togglePinned, type ToolId, type ToolPrefs } from "@/lib/tool-groups";
import { DEFAULT_COLOR2, indicatorLabel, INDICATOR_NAMES, MA_SOURCES, MA_SOURCE_NAMES, MA_TYPES, MA_TYPE_NAMES, MAX_INDICATORS, MAX_MA_PERIOD, VWAP_ANCHORS, type Indicator, type IndicatorKind } from "@/lib/indicators";
import { isPositionDrawing, positionStats, type PositionData } from "@/lib/position";
import { formatMoment } from "./trend-line";
import type { Tool } from "./useDrawings";
import type { PatternsApi } from "./usePatterns";
import { MAX_INSTRUCTION_LENGTH } from "@/lib/ai";
import styles from "./DrawingTools.module.css";

const price = { format: formatPrice }; // always with the decimals of the market on screen

const TOOLS: { id: Tool; label: string; icon: React.ReactNode }[] = [
  {
    id: "cursor",
    label: "Select and move",
    icon: <path d="M5 3l14 7-6 2-2 6z" />,
  },
  {
    id: "horizontal-line",
    label: "Horizontal line",
    icon: (
      <>
        <path d="M3 12h18" />
        <circle cx="12" cy="12" r="2" />
      </>
    ),
  },
  {
    id: "trend-line",
    label: "Trend line",
    icon: (
      <>
        <path d="M5.5 18.5l13-13" />
        <circle cx="5" cy="19" r="2" />
        <circle cx="19" cy="5" r="2" />
      </>
    ),
  },
  {
    id: "ray",
    label: "Ray",
    icon: (
      <>
        <circle cx="5" cy="19" r="2" />
        <path d="M6.5 17.5L13 11" />
        <path d="M13 11l7-7M16 4h4v4" />
      </>
    ),
  },
  {
    id: "extended-line",
    label: "Extended line",
    icon: (
      <>
        <path d="M3 21l5-5M16 8l5-5" />
        <circle cx="9.5" cy="14.5" r="1.8" />
        <circle cx="14.5" cy="9.5" r="1.8" />
        <path d="M11 13l2-2" />
      </>
    ),
  },
  {
    id: "fib-retracement",
    label: "Fib retracement",
    icon: (
      <>
        <path d="M3 5h18M3 10h18M3 15h18M3 20h18" />
        <path d="M5 19L19 6" />
      </>
    ),
  },
  {
    id: "long-position",
    label: "Long position",
    icon: (
      <>
        <rect x="4" y="4" width="16" height="8" rx="1" />
        <rect x="4" y="12" width="16" height="7" rx="1" strokeDasharray="2 3" />
        <path d="M12 9V6M10.5 7.5L12 6l1.5 1.5" />
      </>
    ),
  },
  {
    id: "short-position",
    label: "Short position",
    icon: (
      <>
        <rect x="4" y="12" width="16" height="8" rx="1" />
        <rect x="4" y="5" width="16" height="7" rx="1" strokeDasharray="2 3" />
        <path d="M12 15v3M10.5 16.5L12 18l1.5-1.5" />
      </>
    ),
  },
  {
    id: "fib-channel",
    label: "Fib channel",
    icon: (
      <>
        <path d="M3 17l16-9M5 21l16-9M3 13l16-9" />
      </>
    ),
  },
  {
    id: "fib-fan",
    label: "Fib speed fan",
    icon: (
      <>
        <path d="M4 20L20 5M4 20L20 10M4 20L20 15M4 20h16" />
      </>
    ),
  },
  {
    id: "fib-time-zones",
    label: "Fib time zones",
    icon: (
      <>
        <path d="M5 4v16M8 4v16M12 4v16M19 4v16" />
      </>
    ),
  },
  {
    id: "fib-circles",
    label: "Fib circles",
    icon: (
      <>
        <circle cx="12" cy="12" r="3" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="9.5" />
      </>
    ),
  },
  {
    id: "fib-spiral",
    label: "Fib spiral",
    icon: (
      <>
        <path d="M12 12c0-1 1-1.5 1.5-1s0 2-1.5 2.5c-2 .5-3.5-1-3-3 .7-2.5 3.5-3.5 6-2.5 3 1.2 4 5 2.5 7.5-2 3.5-7 4.5-10.5 2.5" />
      </>
    ),
  },
  {
    id: "fib-extension",
    label: "Fib extension",
    icon: (
      <>
        <path d="M3 4h18M3 9h18M3 14h18" />
        <path d="M4 20l5-9 4 5 7-12" />
      </>
    ),
  },
  {
    id: "fvg",
    label: "FVG box",
    icon: (
      <>
        <rect x="4" y="5" width="16" height="14" rx="1" strokeDasharray="2 3" />
        <path d="M8 16l3-3 2 2 3-4" />
      </>
    ),
  },
  {
    id: "breaker-block",
    label: "Breaker block",
    icon: (
      <>
        <rect x="4" y="5" width="16" height="14" rx="1" />
        <path d="M4 12h16M9 5v14" />
      </>
    ),
  },
  {
    id: "rectangle",
    label: "Rectangle",
    icon: (
      <>
        <rect x="4" y="6" width="16" height="12" rx="1" />
      </>
    ),
  },
  {
    id: "vertical-line",
    label: "Vertical line",
    icon: (
      <>
        <path d="M12 3v18" />
        <circle cx="12" cy="12" r="2" />
      </>
    ),
  },
  {
    id: "curve",
    label: "Curve",
    icon: (
      <>
        <path d="M4 19C8 5 16 5 20 19" />
        <circle cx="4" cy="19" r="1.6" />
        <circle cx="20" cy="19" r="1.6" />
      </>
    ),
  },
  {
    id: "eraser",
    label: "Eraser",
    icon: (
      <>
        <path d="M8 20h12M4.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 20H8l-3.5-3.5a1.4 1.4 0 0 1 0-1z" />
        <path d="M9 11l5 5" />
      </>
    ),
  },
  {
    id: "zoom",
    label: "Zoom in",
    icon: (
      <>
        <circle cx="10.5" cy="10.5" r="6" />
        <path d="M15 15l5 5M10.5 8v5M8 10.5h5" />
      </>
    ),
  },
];

/** The column of tools beside the chart. More tools join it one at a time. */
/** The icon, name and id of every tool, found by id. */
const TOOL_BY_ID = new Map(TOOLS.map((item) => [item.id, item]));
const CURSOR = TOOL_BY_ID.get("cursor")!;

const toolIcon = (children: React.ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/** Where a group's list of tools is opened, in the window's own coordinates (so the rail's scrolling cannot cut it off). */
interface OpenMenu {
  group: string;
  left: number;
  top: number;
}

function ToolRailView({
  prefs,
  onPrefs,
  tool,
  onTool,
  managerOpen,
  onToggleManager,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoomed,
  onResetZoom,
}: {
  /** The tools pinned to the rail, and the tool each group shows: kept on the account. */
  prefs: ToolPrefs;
  onPrefs: (prefs: ToolPrefs) => void;
  tool: Tool;
  onTool: (tool: Tool) => void;
  managerOpen: boolean;
  onToggleManager: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoomed: boolean;
  onResetZoom: () => void;
}) {
  const { pinned, last: lastUsed } = prefs;
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // The list of tools closes when you click anywhere else, or press Esc.
  useEffect(() => {
    if (!menu) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (menuRef.current?.contains(target) || target?.closest("[data-group-caret]")) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  /** Picks a tool, and remembers it as the one its group shows. */
  const pick = (id: ToolId) => {
    const group = groupOf(id);
    if (group && lastUsed[group.id] !== id) onPrefs({ pinned, last: { ...lastUsed, [group.id]: id } });
    setMenu(null);
    onTool(id);
  };
  const pin = (id: ToolId) => onPrefs({ pinned: togglePinned(pinned, id), last: lastUsed });
  const openGroup = (event: React.MouseEvent<HTMLButtonElement>, group: string) => {
    if (menu?.group === group) return setMenu(null);
    const box = event.currentTarget.getBoundingClientRect();
    setMenu({ group, left: box.right + 6, top: box.top });
  };
  const openedGroup = TOOL_GROUPS.find((group) => group.id === menu?.group);

  return (
    <div className={styles.rail} role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
      <button type="button" className={styles.tool} aria-pressed={tool === "cursor"} aria-label={CURSOR.label} title={CURSOR.label} onClick={() => onTool("cursor")}>
        {toolIcon(CURSOR.icon)}
      </button>

      {pinned.length > 0 ? (
        <>
          <span className={styles.divider} aria-hidden="true" />
          {pinned.map((id) => {
            const item = TOOL_BY_ID.get(id)!;
            return (
              <button key={id} type="button" className={styles.tool} aria-pressed={tool === id} aria-label={`${item.label} (pinned)`} title={`${item.label} (pinned)`} onClick={() => pick(id)}>
                {toolIcon(item.icon)}
              </button>
            );
          })}
        </>
      ) : null}

      <span className={styles.divider} aria-hidden="true" />
      {TOOL_GROUPS.map((group) => {
        const shown = TOOL_BY_ID.get(shownTool(group, tool, lastUsed))!;
        const inGroup = (group.tools as readonly string[]).includes(tool);
        return (
          <div key={group.id} className={styles.groupRow}>
            <button type="button" className={styles.tool} aria-pressed={inGroup} aria-label={shown.label} title={`${shown.label} (${group.label})`} onClick={() => pick(shown.id as ToolId)}>
              {toolIcon(shown.icon)}
            </button>
            <button
              type="button"
              className={styles.caret}
              data-group-caret
              aria-label={`More ${group.label.toLowerCase()} tools`}
              title={`More ${group.label.toLowerCase()} tools`}
              aria-haspopup="menu"
              aria-expanded={menu?.group === group.id}
              onClick={(event) => openGroup(event, group.id)}
            >
              <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
                <path d="M2 1l4 3-4 3z" fill="currentColor" />
              </svg>
            </button>
          </div>
        );
      })}

      <button type="button" className={styles.tool} disabled={!zoomed} aria-label="Reset zoom" title="Reset zoom: back to the normal view" onClick={onResetZoom}>
        {toolIcon(
          <>
            <circle cx="10.5" cy="10.5" r="6" />
            <path d="M15 15l5 5M8 10.5h5" />
          </>,
        )}
      </button>
      <span className={styles.divider} aria-hidden="true" />
      <button type="button" className={styles.tool} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" onClick={onUndo}>
        {toolIcon(
          <>
            <path d="M9 14L4 9l5-5" />
            <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
          </>,
        )}
      </button>
      <button type="button" className={styles.tool} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Y)" onClick={onRedo}>
        {toolIcon(
          <>
            <path d="M15 14l5-5-5-5" />
            <path d="M20 9H10a6 6 0 0 0 0 12h3" />
          </>,
        )}
      </button>
      <span className={styles.divider} aria-hidden="true" />
      <button type="button" className={styles.tool} aria-pressed={managerOpen} aria-label="Side panel" title="Side panel: line settings, and all your lines" onClick={onToggleManager}>
        {toolIcon(
          <>
            <path d="M8 6h13M8 12h13M8 18h13" />
            <path d="M3 6h.01M3 12h.01M3 18h.01" />
          </>,
        )}
      </button>

      {menu && openedGroup ? (
        <div
          ref={menuRef}
          className={styles.flyout}
          role="menu"
          aria-label={openedGroup.label}
          style={{ left: menu.left, top: Math.max(8, Math.min(menu.top, window.innerHeight - (openedGroup.tools.length * 38 + 44))) }}
        >
          <p className={styles.flyoutTitle}>{openedGroup.label}</p>
          {openedGroup.tools.map((id) => {
            const item = TOOL_BY_ID.get(id)!;
            const isPinned = pinned.includes(id);
            return (
              <div key={id} className={styles.flyoutRow} data-active={tool === id}>
                <button type="button" role="menuitem" className={styles.flyoutTool} aria-label={item.label} onClick={() => pick(id)}>
                  {toolIcon(item.icon)}
                  <span>{item.label}</span>
                </button>
                <button
                  type="button"
                  className={styles.pin}
                  aria-pressed={isPinned}
                  aria-label={`${isPinned ? "Unpin" : "Pin"} ${item.label}`}
                  title={isPinned ? "Unpin from the rail" : pinned.length >= MAX_PINNED ? `You can pin up to ${MAX_PINNED} tools` : "Pin to the top of the rail"}
                  onClick={() => pin(id)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill={isPinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** The colours the user picked themselves: shown as presets, and added to when they choose a new one. */
export interface Palette {
  saved: string[];
  remember: (color: string) => void;
  clear: () => void;
}

const KIND_NAMES: Record<Drawing["kind"], string> = {
  "horizontal-line": "Horizontal line",
  "trend-line": "Trend line",
  "extended-line": "Extended line",
  ray: "Ray",
  "vertical-line": "Vertical line",
  "fib-retracement": "Fib retracement",
  "fib-extension": "Fib extension",
  "long-position": "Long position",
  "short-position": "Short position",
  curve: "Curve",
  "fib-channel": "Fib channel",
  "fib-fan": "Fib speed fan",
  "fib-time-zones": "Fib time zones",
  "fib-circles": "Fib circles",
  "fib-spiral": "Fib spiral",
  ...BOX_NAMES,
};
const kindName = (drawing: Drawing) => KIND_NAMES[drawing.kind];
/** A short description of where a drawing is: its price, or from which price to which. */
const summary = (drawing: Drawing) =>
  drawing.kind === "horizontal-line"
    ? price.format(drawing.data.price)
    : drawing.kind === "vertical-line"
      ? formatMoment(drawing.data.time)
      : isPositionDrawing(drawing)
        ? `${price.format(drawing.data.entry.price)} · R:R ${positionStats(drawing.data).ratio.toFixed(2)}`
        : isThreePoint(drawing)
        ? `${price.format(drawing.data.a.price)} → ${price.format(drawing.data.b.price)} → ${price.format(drawing.data.c.price)}`
        : `${price.format(drawing.data.start.price)} → ${price.format(drawing.data.end.price)}`;

/** The indicators on the charts: switch each on or off, change its settings and look, add another, or remove it. */
function IndicatorsSection({ indicators, palette }: { indicators: IndicatorsApi; palette: Palette }) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <details className={styles.indicators} open>
      <summary className={styles.indicatorsHead}>
        <span className={styles.title}>Indicators ({indicators.items.length})</span>
      </summary>
      {indicators.items.length === 0 ? <p className={styles.note}>None yet. Indicators work out lines from the candles to help read the trend, the momentum and the volume.</p> : null}
      <ul className={styles.list}>
        {indicators.items.map((indicator) => (
          <li key={indicator.id} className={styles.indicatorItem}>
            <div className={styles.indicatorRow}>
              <button
                type="button"
                className={styles.eye}
                aria-pressed={indicator.visible}
                aria-label={`${indicator.visible ? "Hide" : "Show"} ${indicatorLabel(indicator)}`}
                title={indicator.visible ? "Hide on the chart" : "Show on the chart"}
                onClick={() => indicators.change(indicator.id, { visible: !indicator.visible })}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <circle cx="7" cy="7" r="6" fill={indicator.visible ? indicator.style.color : "none"} stroke={indicator.style.color} strokeWidth="1.5" />
                </svg>
              </button>
              <button type="button" className={styles.indicatorName} aria-expanded={open === indicator.id} onClick={() => setOpen(open === indicator.id ? null : indicator.id)}>
                {indicatorLabel(indicator)}
              </button>
              <button type="button" className={styles.delete} aria-label={`Remove ${indicatorLabel(indicator)}`} title="Remove" onClick={() => indicators.remove(indicator.id)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" />
                </svg>
              </button>
            </div>
            {indicators.notices[indicator.id] ? <p className={styles.indicatorNotice}>{indicators.notices[indicator.id]}</p> : null}
            {open === indicator.id ? <IndicatorSettings indicator={indicator} palette={palette} onChange={(changes) => indicators.change(indicator.id, changes)} /> : null}
          </li>
        ))}
      </ul>
      {adding ? (
        <div className={styles.addList} role="menu" aria-label="Add an indicator">
          {(Object.keys(INDICATOR_NAMES) as IndicatorKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              role="menuitem"
              className={styles.addItem}
              aria-label={`Add ${INDICATOR_NAMES[kind].name}`}
              onClick={() => {
                indicators.add(kind);
                setAdding(false);
              }}
            >
              <span>{INDICATOR_NAMES[kind].name}</span>
              <span className={styles.note}>{INDICATOR_NAMES[kind].about}</span>
            </button>
          ))}
        </div>
      ) : null}
      <button type="button" className={styles.textButton} disabled={indicators.items.length >= MAX_INDICATORS} aria-expanded={adding} onClick={() => setAdding((on) => !on)}>
        {adding ? "Cancel" : "Add indicator"}
      </button>
    </details>
  );
}

const EXAMPLES = ["Mark the main support and resistance", "Draw a fib on the last big move", "Draw the current trend line"];

/** Everything to do with the AI: find patterns by rules or ask in words, then keep the suggestions you want. */
function AiSection({ patterns }: { patterns: PatternsApi }) {
  const { suggestions, available, asking, reply } = patterns;
  const [instruction, setInstruction] = useState("");
  return (
    <div className={styles.ai}>
      <section className={styles.aiCard} aria-labelledby="ai-find">
        <h3 id="ai-find">Find patterns</h3>
        <p className={styles.note}>Marks fair value gaps and breaker blocks on this chart.</p>
        <button type="button" className={styles.aiPrimary} onClick={patterns.find}>
          Find patterns
        </button>
      </section>

      <form
        className={styles.aiCard}
        aria-labelledby="ai-ask"
        onSubmit={(event) => {
          event.preventDefault();
          if (available && !asking && instruction.trim()) patterns.ask(instruction.trim());
        }}
      >
        <h3 id="ai-ask">Ask AI</h3>
        <textarea
          className={styles.askInput}
          aria-label="Tell the AI what to mark"
          placeholder="Tell me what to mark…"
          rows={3}
          maxLength={MAX_INSTRUCTION_LENGTH}
          value={instruction}
          disabled={available === false}
          onChange={(event) => setInstruction(event.target.value)}
        />
        <div className={styles.examples}>
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className={styles.example} disabled={available === false} onClick={() => setInstruction(example)}>
              {example}
            </button>
          ))}
        </div>
        <button type="submit" className={styles.aiPrimary} disabled={available !== true || asking || !instruction.trim()}>
          {asking ? "Thinking…" : "Ask AI"}
        </button>
        {available === false ? <p className={styles.note}>Asking in words is not available right now. Try again in a moment.</p> : null}
      </form>

      {reply ? (
        <p className={styles.aiReply} role="status">
          {reply}
        </p>
      ) : null}

      {suggestions === null ? (
        <p className={styles.note}>Suggestions can be wrong: check each one before you rely on it.</p>
      ) : (
        <section className={styles.aiCard} aria-label="Suggestions">
          <p className={styles.note}>{suggestions.length === 0 ? "Nothing new to suggest on these candles." : `${suggestions.length} suggested. They are not saved until you keep them.`}</p>
          {suggestions.length > 0 ? (
            <>
              <ul className={styles.suggestions}>
                {suggestions.map(({ drawing, name, where, reason }) => (
                  <li key={drawing.id} className={styles.row}>
                    <button type="button" className={styles.rowButton} onClick={() => patterns.keep(drawing.id)} aria-label={`Keep ${name} ${where}`} title={reason ? `Keep this one. ${reason}` : "Keep this one"}>
                      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                        <circle cx="7" cy="7" r="6" fill={drawing.style.color} />
                      </svg>
                      <span className={styles.rowName}>{name}</span>
                      <span className={styles.value}>{where}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className={styles.aiPrimary} onClick={patterns.keepAll}>
                Keep all
              </button>
              <button type="button" className={styles.textButton} onClick={patterns.clear}>
                Clear suggestions
              </button>
            </>
          ) : null}
        </section>
      )}
    </div>
  );
}

const PANEL_TABS = [
  { id: "manual", label: "Manual" },
  { id: "ai", label: "AI mode" },
] as const;
export type PanelTab = (typeof PANEL_TABS)[number]["id"];

/** A whole number or a decimal in a box: applied when you press Enter or leave it; a number that can't be used is put back. */
function NumberField({ label, value, min, max, whole = true, onCommit }: { label: string; value: number; min: number; max: number; whole?: boolean; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const typed = Number((draft ?? "").replace(",", "."));
    if (draft !== null && Number.isFinite(typed) && typed >= min && typed <= max && (!whole || Number.isInteger(typed)) && typed !== value) onCommit(typed);
    setDraft(null);
  };
  return (
    <label className={styles.priceRow}>
      <span>{label}</span>
      <input
        className={styles.hex}
        type="text"
        inputMode={whole ? "numeric" : "decimal"}
        value={draft ?? String(value)}
        aria-label={label}
        title={`${min} to ${max}`}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
    </label>
  );
}

/** Which price an indicator follows: the close, open, high, low, or the middle of high and low. */
function SourceSelect({ value, onChange }: { value: Indicator["params"] extends infer P ? (P extends { source: infer S } ? S : never) : never; onChange: (source: typeof value) => void }) {
  return (
    <label className={styles.priceRow}>
      <span>Price</span>
      <select className={styles.select} value={value} aria-label="Price used" onChange={(event) => onChange(event.target.value as typeof value)}>
        {MA_SOURCES.map((source) => (
          <option key={source} value={source}>
            {MA_SOURCE_NAMES[source]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One indicator's settings: what it is worked out from and how many candles, and its look. */
function IndicatorSettings({ indicator, palette, onChange }: { indicator: Indicator; palette: Palette; onChange: (changes: Parameters<IndicatorsApi["change"]>[1]) => void }) {
  const look = <StyleControls style={indicator.style} onChange={(changes) => onChange({ style: changes })} palette={palette} />;
  const second = (label: string) => (
    <ColorField color={indicator.style.color2 ?? DEFAULT_COLOR2} onChange={(next) => onChange({ style: { color2: next } })} palette={palette} label={label} />
  );

  switch (indicator.kind) {
    case "moving-average": {
      const { params } = indicator;
      return (
        <div className={styles.fillBox}>
          <div className={styles.group} role="radiogroup" aria-label="Kind of average">
            {MA_TYPES.map((type) => (
              <button key={type} type="button" role="radio" aria-checked={params.type === type} className={styles.biasChoice} title={`${MA_TYPE_NAMES[type]} moving average`} onClick={() => onChange({ params: { ...params, type } })}>
                {type.toUpperCase()}
              </button>
            ))}
          </div>
          <NumberField label="Period" value={params.period} min={1} max={MAX_MA_PERIOD} onCommit={(period) => onChange({ params: { ...params, period } })} />
          <SourceSelect value={params.source} onChange={(source) => onChange({ params: { ...params, source } })} />
          {look}
        </div>
      );
    }
    case "rsi": {
      const { params } = indicator;
      return (
        <div className={styles.fillBox}>
          <NumberField label="Period" value={params.period} min={2} max={200} onCommit={(period) => onChange({ params: { ...params, period } })} />
          <SourceSelect value={params.source} onChange={(source) => onChange({ params: { ...params, source } })} />
          <p className={styles.note}>Above 70 is often read as overbought, below 30 as oversold.</p>
          {look}
        </div>
      );
    }
    case "macd": {
      const { params } = indicator;
      return (
        <div className={styles.fillBox}>
          <NumberField label="Fast period" value={params.fast} min={2} max={Math.min(200, params.slow - 1)} onCommit={(fast) => onChange({ params: { ...params, fast } })} />
          <NumberField label="Slow period" value={params.slow} min={params.fast + 1} max={400} onCommit={(slow) => onChange({ params: { ...params, slow } })} />
          <NumberField label="Signal period" value={params.signal} min={1} max={200} onCommit={(signal) => onChange({ params: { ...params, signal } })} />
          <SourceSelect value={params.source} onChange={(source) => onChange({ params: { ...params, source } })} />
          <span className={styles.title}>MACD line</span>
          {look}
          <span className={styles.title}>Signal line</span>
          {second("Signal colour")}
        </div>
      );
    }
    case "bollinger": {
      const { params } = indicator;
      return (
        <div className={styles.fillBox}>
          <NumberField label="Period" value={params.period} min={2} max={500} onCommit={(period) => onChange({ params: { ...params, period } })} />
          <NumberField label="Width (std. devs)" value={params.multiplier} min={0.1} max={10} whole={false} onCommit={(multiplier) => onChange({ params: { ...params, multiplier } })} />
          <SourceSelect value={params.source} onChange={(source) => onChange({ params: { ...params, source } })} />
          <span className={styles.title}>Bands</span>
          {look}
          <span className={styles.title}>Middle line</span>
          {second("Middle colour")}
        </div>
      );
    }
    case "volume":
      return (
        <div className={styles.fillBox}>
          <p className={styles.note}>Each column is the volume of one candle: green when it closed higher than it opened, red when lower.</p>
        </div>
      );
    case "vwap": {
      const { params } = indicator;
      return (
        <div className={styles.fillBox}>
          <div className={styles.group} role="radiogroup" aria-label="Starts again">
            {VWAP_ANCHORS.map((anchor) => (
              <button key={anchor} type="button" role="radio" aria-checked={params.anchor === anchor} className={styles.biasChoice} onClick={() => onChange({ params: { anchor } })}>
                {anchor === "day" ? "Day" : anchor === "week" ? "Week" : "Month"}
              </button>
            ))}
          </div>
          <p className={styles.note}>The line starts again at the beginning of each {params.anchor} (UTC).</p>
          {look}
        </div>
      );
    }
  }
}

/** One price in a box: typed, and applied when you press Enter or leave the box. A price that can't be used is put back. */
function PriceField({ label, value, onCommit }: { label: string; value: number; onCommit: (price: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const typed = Number((draft ?? "").replace(/,/g, ""));
    if (draft !== null && Number.isFinite(typed) && typed > 0 && typed !== value) onCommit(typed);
    setDraft(null);
  };
  return (
    <label className={styles.priceRow}>
      <span>{label}</span>
      <input
        className={styles.hex}
        type="text"
        inputMode="decimal"
        value={draft ?? price.format(value)}
        aria-label={`${label} price`}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
    </label>
  );
}

/** A position's three prices, typed exactly, with what they come to. */
function PositionFields({ data, onChange }: { data: PositionData; onChange: (changes: { entry?: number; stop?: number; target?: number }) => void }) {
  const stats = positionStats(data);
  return (
    <div className={styles.fillBox}>
      <PriceField label="Target" value={data.targetPrice} onCommit={(target) => onChange({ target })} />
      <PriceField label="Entry" value={data.entry.price} onCommit={(entry) => onChange({ entry })} />
      <PriceField label="Stop" value={data.stopPrice} onCommit={(stop) => onChange({ stop })} />
      <p className={styles.note}>
        Risk {price.format(stats.risk)} ({stats.riskPercent.toFixed(2)}%) · Reward {price.format(stats.reward)} ({stats.rewardPercent.toFixed(2)}%) · R:R {stats.ratio.toFixed(2)}
      </p>
    </div>
  );
}

/** The levels each Fibonacci tool offers (`plain`: numbers, not ratios with colours). */
const LEVEL_SETS: Partial<Record<Drawing["kind"], { available: readonly number[]; plain?: boolean }>> = {
  "fib-retracement": { available: FIB_LEVELS },
  "fib-extension": { available: FIB_EXTENSION_LEVELS },
  "fib-channel": { available: FIB_CHANNEL_LEVELS },
  "fib-fan": { available: FIB_FAN_LEVELS },
  "fib-time-zones": { available: FIB_TIME_ZONE_NUMBERS, plain: true },
  "fib-circles": { available: FIB_CIRCLE_LEVELS },
};

/** The Fibonacci drawings whose lines can carry on to the right. All of them start by stopping at their own points. */
const FIB_EXTEND_KINDS: readonly string[] = ["fib-retracement", "fib-extension", "fib-channel", "fib-fan"];

const HEX = /^#[0-9a-f]{6}$/i;

/** Quick swatches, a full colour picker (the system's, with eyedropper), and a box to type or paste a hex code. */
function ColorField({ color, onChange, palette, label = "Colour" }: { color: string; onChange: (color: string) => void; palette: Palette; label?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  // The browser says a colour is final (the picker was closed) with a plain "change" event, which React does not expose.
  const picker = useRef<HTMLInputElement>(null);
  const { remember } = palette;
  useEffect(() => {
    const input = picker.current;
    if (!input) return;
    const done = () => remember(input.value);
    input.addEventListener("change", done);
    return () => input.removeEventListener("change", done);
  }, [remember]);
  const current = color.toLowerCase();
  const custom = !(DRAWING_COLORS as readonly string[]).includes(current) && !palette.saved.includes(current);
  return (
    <div className={styles.colorField}>
      <div className={styles.group} role="radiogroup" aria-label={label}>
        {DRAWING_COLORS.map((swatch) => (
          <button key={swatch} type="button" role="radio" aria-checked={current === swatch} aria-label={`${label} ${swatch}`} className={styles.swatch} onClick={() => onChange(swatch)}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="8" fill={swatch} />
            </svg>
          </button>
        ))}
      </div>
      {palette.saved.length > 0 ? (
        <div className={styles.group} role="radiogroup" aria-label={`Your saved ${label.toLowerCase()}s`}>
          {palette.saved.map((swatch) => (
            <button key={swatch} type="button" role="radio" aria-checked={current === swatch} aria-label={`Saved ${label.toLowerCase()} ${swatch}`} title={swatch} className={styles.swatch} onClick={() => onChange(swatch)}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <circle cx="9" cy="9" r="8" fill={swatch} />
              </svg>
            </button>
          ))}
          <button type="button" className={styles.linkButton} onClick={palette.clear} title="Remove your saved colours">
            Clear
          </button>
        </div>
      ) : null}
      <label className={styles.picker} title={`Pick any ${label.toLowerCase()}`} data-custom={custom}>
        <input ref={picker} type="color" value={HEX.test(color) ? color.toLowerCase() : "#f5c542"} aria-label={`Pick any ${label.toLowerCase()}`} onChange={(event) => onChange(event.target.value)} onBlur={(event) => palette.remember(event.target.value)} />
        <span style={custom ? { background: color } : undefined} aria-hidden="true" />
      </label>
      <input
        className={styles.hex}
        type="text"
        value={draft ?? color}
        spellCheck={false}
        maxLength={7}
        aria-label={`${label} code`}
        onChange={(event) => {
          const value = event.target.value.trim();
          setDraft(value);
          if (HEX.test(value)) onChange(value.toLowerCase());
        }}
        onFocus={(event) => event.target.select()}
        onBlur={() => {
          if (HEX.test(draft ?? "")) palette.remember(draft!);
          setDraft(null);
        }}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
    </div>
  );
}

/** Colour, thickness and line style: the same controls for a selected line and for the default look of new ones. */
export function StyleControls({ style, onChange, palette }: { style: DrawingStyle; onChange: (changes: Partial<DrawingStyle>) => void; palette: Palette }) {
  const { color, width, line } = style;
  return (
    <>
      <ColorField color={color} onChange={(next) => onChange({ color: next })} palette={palette} />

      <div className={styles.group} role="radiogroup" aria-label="Thickness">
        {LINE_WIDTHS.map((value) => (
          <button key={value} type="button" role="radio" aria-checked={width === value} aria-label={`Thickness ${value}`} className={styles.choice} onClick={() => onChange({ width: value })}>
            <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
              <line x1="1" y1="7" x2="21" y2="7" stroke="currentColor" strokeWidth={value} strokeLinecap="round" />
            </svg>
          </button>
        ))}
      </div>

      <div className={styles.group} role="radiogroup" aria-label="Line style">
        {LINE_STYLES.map((value) => (
          <button key={value} type="button" role="radio" aria-checked={line === value} aria-label={`${value} line`} className={styles.choice} onClick={() => onChange({ line: value })}>
            <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
              <line x1="1" y1="7" x2="21" y2="7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={value === "solid" ? undefined : value === "dashed" ? "5 3" : "1 4"} />
            </svg>
          </button>
        ))}
      </div>
    </>
  );
}

/** A rectangle's inside: its colour and how opaque it is, and whether it carries on to the right edge of the chart. */
function RectangleControls({
  style,
  extendRight,
  bias,
  palette,
  onRestyle,
  onExtendRight,
  onBias,
}: {
  style: DrawingStyle;
  extendRight: boolean;
  /** Which way a gap or block points; null for a plain rectangle, which has no direction. */
  bias: Bias | null;
  palette: Palette;
  onRestyle: (changes: Partial<DrawingStyle>) => void;
  onExtendRight: (extend: boolean) => void;
  onBias: (bias: Bias) => void;
}) {
  const opacity = Math.round((style.fillOpacity ?? DEFAULT_FILL_OPACITY) * 100);
  return (
    <div className={styles.fillBox}>
      {bias ? (
        <div className={styles.group} role="radiogroup" aria-label="Direction">
          {(["bullish", "bearish"] as const).map((value) => (
            <button key={value} type="button" role="radio" aria-checked={bias === value} className={styles.biasChoice} onClick={() => onBias(value)}>
              {value === "bullish" ? "Bullish" : "Bearish"}
            </button>
          ))}
        </div>
      ) : null}
      <span className={styles.title}>Fill</span>
      <ColorField color={style.fill ?? style.color} onChange={(next) => onRestyle({ fill: next })} palette={palette} label="Fill" />
      <label className={styles.sliderRow}>
        <span>Opacity</span>
        <input type="range" min={0} max={100} step={5} value={opacity} aria-label="Fill opacity" onChange={(event) => onRestyle({ fillOpacity: Number(event.target.value) / 100 })} />
        <span className={styles.value}>{opacity}%</span>
      </label>
      <label className={styles.switchRow}>
        <span>Extend to the right</span>
        <input type="checkbox" role="switch" checked={extendRight} onChange={() => onExtendRight(!extendRight)} aria-label="Extend to the right" />
      </label>
    </div>
  );
}

/** Which Fibonacci levels a retracement shows. At least one stays on. */
function FibLevels({ available, levels, plain = false, onChange }: { available: readonly number[]; levels: readonly number[]; plain?: boolean; onChange: (levels: number[]) => void }) {
  return (
    <fieldset className={styles.levels}>
      <legend className={styles.title}>Levels</legend>
      {available.map((level) => {
        const on = levels.includes(level);
        return (
          <label key={level} className={styles.levelRow}>
            <input
              type="checkbox"
              checked={on}
              disabled={on && levels.length === 1}
              onChange={() => onChange(available.filter((candidate) => (candidate === level ? !on : levels.includes(candidate))))}
            />
            {plain ? null : (
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <circle cx="5" cy="5" r="4.5" fill={FIB_COLORS[level] ?? "#8a98a2"} />
              </svg>
            )}
            <span>{level}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** Keeps the drawing tool on after each line, so the next click places another (off by default, as in TradingView). */
function StayToggle({ stay, onToggle }: { stay: boolean; onToggle: () => void }) {
  return (
    <label className={styles.switchRow} title="When on, the tool stays active after each line. When off, it goes back to the cursor.">
      <span>Stay in drawing mode</span>
      <input type="checkbox" role="switch" checked={stay} onChange={onToggle} aria-label="Stay in drawing mode" />
    </label>
  );
}

/** The settings of whatever you are working on: the selected line, or else the look new lines will start with. */
function Properties({
  selected,
  defaultStyle,
  tool,
  palette,
  onRestyle,
  onChangeDefault,
  onChangeLevels,
  onChangeExtendRight,
  onChangeBias,
  onChangeClockwise,
  onChangePosition,
  onDelete,
}: {
  selected: Drawing | null;
  defaultStyle: DrawingStyle;
  tool: Tool;
  palette: Palette;
  onRestyle: (changes: Partial<DrawingStyle>) => void;
  onChangeDefault: (changes: Partial<DrawingStyle>) => void;
  onChangeLevels: (levels: number[]) => void;
  onChangeExtendRight: (extend: boolean) => void;
  onChangeBias: (bias: Bias) => void;
  onChangeClockwise: (clockwise: boolean) => void;
  onChangePosition: (changes: { entry?: number; stop?: number; target?: number }) => void;
  onDelete: () => void;
}) {
  if (selected) {
    return (
      <section className={styles.section} aria-label="Selected drawing">
        <div className={styles.sectionHead}>
          <span className={styles.title}>
            {kindName(selected)} <span className={styles.value}>{summary(selected)}</span>
          </span>
          <button type="button" className={styles.delete} onClick={onDelete} aria-label="Delete line" title="Delete (Del)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" />
            </svg>
          </button>
        </div>
        <StyleControls style={selected.style} onChange={onRestyle} palette={palette} />
        {LEVEL_SETS[selected.kind] && "levels" in selected.data ? (
          <FibLevels available={LEVEL_SETS[selected.kind]!.available} plain={LEVEL_SETS[selected.kind]!.plain} levels={selected.data.levels} onChange={onChangeLevels} />
        ) : null}
        {FIB_EXTEND_KINDS.includes(selected.kind) ? (
          <label className={styles.switchRow}>
            <span>Extend lines to the right</span>
            <input
              type="checkbox"
              role="switch"
              checked={(selected.data as { extendRight?: boolean }).extendRight ?? false}
              onChange={() => onChangeExtendRight(!((selected.data as { extendRight?: boolean }).extendRight ?? false))}
              aria-label="Extend lines to the right"
            />
          </label>
        ) : null}
        {isPositionDrawing(selected) ? <PositionFields data={selected.data} onChange={onChangePosition} /> : null}
        {selected.kind === "fib-spiral" ? (
          <label className={styles.switchRow}>
            <span>Clockwise</span>
            <input type="checkbox" role="switch" checked={selected.data.clockwise ?? false} onChange={() => onChangeClockwise(!(selected.data.clockwise ?? false))} aria-label="Clockwise" />
          </label>
        ) : null}
        {isBoxDrawing(selected) ? (
          <RectangleControls
            style={selected.style}
            extendRight={selected.data.extendRight ?? false}
            bias={selected.kind !== "rectangle" ? (selected.data.bias ?? "bullish") : null}
            palette={palette}
            onRestyle={onRestyle}
            onExtendRight={onChangeExtendRight}
            onBias={onChangeBias}
          />
        ) : null}
        <p className={styles.note}>New lines start with this look.</p>
      </section>
    );
  }
  return (
    <section className={styles.section} aria-label="Style for new lines">
      <div className={styles.sectionHead}>
        <span className={styles.title}>{tool === "cursor" ? "Style for new lines" : "New line"}</span>
      </div>
      <StyleControls style={defaultStyle} onChange={onChangeDefault} palette={palette} />
      <p className={styles.note}>Saved to your account. Select a line to change just that one.</p>
    </section>
  );
}

/** Every line on this market, to pick any of them and delete the picked ones, or all, with one click. */
function SidePanelView({
  indicators,
  patterns,
  tab,
  onTab,
  items,
  selected,
  tool,
  stay,
  onToggleStay,
  defaultStyle,
  palette,
  onRestyle,
  onChangeDefault,
  onChangeLevels,
  onChangeExtendRight,
  onChangeBias,
  onChangeClockwise,
  onChangePosition,
  onDeleteSelected,
  onSelect,
  onDelete,
}: {
  indicators: IndicatorsApi;
  patterns: PatternsApi;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  items: Drawing[];
  selected: Drawing | null;
  tool: Tool;
  stay: boolean;
  onToggleStay: () => void;
  defaultStyle: DrawingStyle;
  palette: Palette;
  onRestyle: (changes: Partial<DrawingStyle>) => void;
  onChangeDefault: (changes: Partial<DrawingStyle>) => void;
  onChangeLevels: (levels: number[]) => void;
  onChangeExtendRight: (extend: boolean) => void;
  onChangeBias: (bias: Bias) => void;
  onChangeClockwise: (clockwise: boolean) => void;
  onChangePosition: (changes: { entry?: number; stop?: number; target?: number }) => void;
  onDeleteSelected: () => void;
  onSelect: (id: string) => void;
  onDelete: (ids: string[]) => void;
}) {
  const selectedId = selected?.id ?? null;
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const ids = items.map((item) => item.id);
  const picked = ids.filter((id) => checked.has(id));
  const allPicked = ids.length > 0 && picked.length === ids.length;

  const toggle = (id: string) =>
    setChecked((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <aside className={styles.manager} aria-label="Side panel">
      <div className={styles.tabs} role="tablist" aria-label="How to mark the chart">
        {PANEL_TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`panel-tab-${id}`}
            aria-controls={`panel-${id}`}
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            className={styles.tab}
            onClick={() => onTab(id)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              const other = id === "ai" ? "manual" : "ai";
              onTab(other);
              document.getElementById(`panel-tab-${other}`)?.focus();
            }}
          >
            {id === "ai" ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" />
              </svg>
            ) : null}
            {label}
          </button>
        ))}
      </div>
      {/* Both stay in place, so what you typed or ticked is still there when you come back. */}
      <div className={styles.tabPanel} role="tabpanel" id="panel-ai" aria-labelledby="panel-tab-ai" hidden={tab !== "ai"}>
        <AiSection patterns={patterns} />
      </div>
      <div className={styles.tabPanel} role="tabpanel" id="panel-manual" aria-labelledby="panel-tab-manual" hidden={tab !== "manual"}>
      <StayToggle stay={stay} onToggle={onToggleStay} />
      <Properties selected={selected} defaultStyle={defaultStyle} tool={tool} palette={palette} onRestyle={onRestyle} onChangeDefault={onChangeDefault} onChangeLevels={onChangeLevels} onChangeExtendRight={onChangeExtendRight} onChangeBias={onChangeBias} onChangeClockwise={onChangeClockwise} onChangePosition={onChangePosition} onDelete={onDeleteSelected} />
      <IndicatorsSection indicators={indicators} palette={palette} />

      <div className={styles.managerHead}>
        <label className={styles.checkRow}>
          <input type="checkbox" checked={allPicked} disabled={ids.length === 0} onChange={() => setChecked(allPicked ? new Set() : new Set(ids))} />
          <span className={styles.title}>Lines ({ids.length})</span>
        </label>
      </div>

      {items.length === 0 ? (
        <p className={styles.note}>No lines on this market yet. Pick the line tool and click the chart.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item.id} className={styles.row} data-selected={item.id === selectedId}>
              <input type="checkbox" checked={checked.has(item.id)} onChange={() => toggle(item.id)} aria-label={`Tick ${kindName(item).toLowerCase()} ${summary(item)}`} />
              <button type="button" className={styles.rowButton} onClick={() => onSelect(item.id)} aria-current={item.id === selectedId ? "true" : undefined}>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <circle cx="7" cy="7" r="6" fill={item.style.color} />
                </svg>
                <span className={styles.rowName}>{kindName(item)}</span>
                <span className={styles.value}>{summary(item)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className={styles.managerActions}>
        <button
          type="button"
          className={styles.dangerButton}
          disabled={picked.length === 0}
          onClick={() => {
            onDelete(picked);
            setChecked(new Set());
          }}
        >
          Delete ticked{picked.length > 0 ? ` (${picked.length})` : ""}
        </button>
        {confirmAll ? (
          <div className={styles.confirm} role="alertdialog" aria-label="Delete all lines">
            <span>Delete all {ids.length} lines on this market?</span>
            <button
              type="button"
              className={styles.dangerButton}
              onClick={() => {
                onDelete(ids);
                setChecked(new Set());
                setConfirmAll(false);
              }}
            >
              Yes, delete all
            </button>
            <button type="button" className={styles.textButton} onClick={() => setConfirmAll(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" className={styles.textButton} disabled={ids.length === 0} onClick={() => setConfirmAll(true)}>
            Delete all
          </button>
        )}
      </div>
      </div>
    </aside>
  );
}

// The chart redraws its price readout on every pointer move; these two need not be drawn again unless something they show changed.
export const ToolRail = memo(ToolRailView);
export const SidePanel = memo(SidePanelView);
