"use client";

import { DRAWING_COLORS, LINE_STYLES, LINE_WIDTHS, type Drawing, type DrawingStyle } from "@/lib/drawings";
import type { Tool } from "./useDrawings";
import styles from "./DrawingTools.module.css";

const price = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
];

/** The column of tools beside the chart. More tools join it one at a time. */
export function ToolRail({
  tool,
  onTool,
  stay,
  onToggleStay,
  defaultsOpen,
  onToggleDefaults,
}: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  stay: boolean;
  onToggleStay: () => void;
  defaultsOpen: boolean;
  onToggleDefaults: () => void;
}) {
  const icon = (children: React.ReactNode) => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
  return (
    <div className={styles.rail} role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
      {TOOLS.map((item) => (
        <button key={item.id} type="button" className={styles.tool} aria-pressed={tool === item.id} aria-label={item.label} title={item.label} onClick={() => onTool(item.id)}>
          {icon(item.icon)}
        </button>
      ))}
      <span className={styles.divider} aria-hidden="true" />
      <button
        type="button"
        className={styles.tool}
        aria-pressed={stay}
        aria-label="Stay in drawing mode"
        title={stay ? "Stay in drawing mode: on. The tool stays active after each line." : "Stay in drawing mode: off. The tool switches back to the cursor after each line."}
        onClick={onToggleStay}
      >
        {icon(
          stay ? (
            <>
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </>
          ) : (
            <>
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 7.5-2" />
            </>
          ),
        )}
      </button>
      <button type="button" className={styles.tool} aria-pressed={defaultsOpen} aria-label="Style for new lines" title="Style for new lines" onClick={onToggleDefaults}>
        {icon(
          <>
            <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.2-1.6-.4-1 .2-2.1 1.4-2.1H17a4 4 0 0 0 4-4C21 6.9 17 3 12 3z" />
            <circle cx="7.5" cy="11" r="1" />
            <circle cx="11" cy="7.5" r="1" />
            <circle cx="15.5" cy="8" r="1" />
          </>,
        )}
      </button>
    </div>
  );
}

/** Colour, thickness and line style: the same controls for a selected line and for the default look of new ones. */
function StyleControls({ style, onChange }: { style: DrawingStyle; onChange: (changes: Partial<DrawingStyle>) => void }) {
  const { color, width, line } = style;
  return (
    <>
      <div className={styles.group} role="radiogroup" aria-label="Colour">
        {DRAWING_COLORS.map((swatch) => (
          <button key={swatch} type="button" role="radio" aria-checked={color.toLowerCase() === swatch} aria-label={`Colour ${swatch}`} className={styles.swatch} onClick={() => onChange({ color: swatch })}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="8" fill={swatch} />
            </svg>
          </button>
        ))}
      </div>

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

/** Shown while no line is selected and the style button is on: the look new lines start with. */
export function DefaultsPanel({ style, onChange }: { style: DrawingStyle; onChange: (changes: Partial<DrawingStyle>) => void }) {
  return (
    <div className={styles.panel} role="group" aria-label="Style for new lines">
      <span className={styles.title}>Style for new lines</span>
      <StyleControls style={style} onChange={onChange} />
      <span className={styles.note}>Saved to your account</span>
    </div>
  );
}

/** Shown over the chart while a line is selected: its price, colour, thickness, style, and delete. */
export function SelectionPanel({
  drawing,
  onRestyle,
  onUseAsDefault,
  onDelete,
}: {
  drawing: Drawing;
  onRestyle: (changes: Partial<DrawingStyle>) => void;
  onUseAsDefault: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={styles.panel} role="group" aria-label="Selected line">
      <span className={styles.title}>
        Horizontal line <span className={styles.value}>{price.format(drawing.data.price)}</span>
      </span>

      <StyleControls style={drawing.style} onChange={onRestyle} />

      <button type="button" className={styles.textButton} onClick={onUseAsDefault} title="Start every new line with this colour, thickness and style">
        Use for new lines
      </button>

      <button type="button" className={styles.delete} onClick={onDelete} aria-label="Delete line" title="Delete (Del)">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" />
        </svg>
      </button>
    </div>
  );
}
