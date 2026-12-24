import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type { TimeAxis } from "@/lib/chart-time";
import { DEFAULT_FILL_OPACITY, type DrawingStyle, type Point } from "@/lib/drawings";
import { pointToScreen, type Screen } from "./trend-line";

type Chart = IChartApiBase<Time>;
type Series = ISeriesApi<"Candlestick">;

/** The parts of a rectangle that can be grabbed: its corners, its sides, and (once selected) its inside. */
export type RectPart = "nw" | "ne" | "se" | "sw" | "n" | "e" | "s" | "w" | "body";
export const RECT_PARTS: readonly string[] = ["nw", "ne", "se", "sw", "n", "e", "s", "w", "body"];
export const isRectPart = (part: string): part is RectPart => RECT_PARTS.includes(part);

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const HANDLE_RADIUS = 4.5;
const HANDLE_GRAB_PX = 9;
const DASH: Record<DrawingStyle["line"], number[]> = { solid: [], dashed: [8, 6], dotted: [2, 5] };

interface Surface {
  useMediaCoordinateSpace<T>(callback: (scope: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => T): T;
}

/** A box between two corners, with a fill, and round handles at its corners and sides while selected or hovered. */
export class RectangleView implements ISeriesPrimitive<Time> {
  private chart: Chart | null = null;
  private series: Series | null = null;
  private redraw: (() => void) | null = null;
  private start: Point | null = null;
  private end: Point | null = null;
  private extendRight = false;
  private style: DrawingStyle = { color: "#f5c542", width: 2, line: "solid" };
  private selected = false;
  private hovered = false;
  private label = "";

  constructor(private readonly axis: () => TimeAxis) {}

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series as Series;
    this.redraw = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.redraw = null;
  }

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean, hovered = false, extendRight = false, label = ""): void {
    this.label = label;
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.extendRight = extendRight;
    this.redraw?.();
  }

  /** Where the two corners are on screen now. */
  ends(): { start: Screen; end: Screen } | null {
    if (!this.chart || !this.series || !this.start || !this.end) return null;
    const start = pointToScreen(this.chart, this.series, this.axis(), this.start);
    const end = pointToScreen(this.chart, this.series, this.axis(), this.end);
    return start && end ? { start, end } : null;
  }

  /** The box between the two corners, on screen. */
  private bounds(): { box: Bounds } | null {
    const ends = this.ends();
    if (!ends) return null;
    const box = { left: Math.min(ends.start.x, ends.end.x), top: Math.min(ends.start.y, ends.end.y), right: Math.max(ends.start.x, ends.end.x), bottom: Math.max(ends.start.y, ends.end.y) };
    return { box };
  }

  private handles(box: Bounds): { part: RectPart; x: number; y: number }[] {
    const midX = (box.left + box.right) / 2;
    const midY = (box.top + box.bottom) / 2;
    return [
      { part: "nw", x: box.left, y: box.top },
      { part: "ne", x: box.right, y: box.top },
      { part: "se", x: box.right, y: box.bottom },
      { part: "sw", x: box.left, y: box.bottom },
      { part: "n", x: midX, y: box.top },
      { part: "s", x: midX, y: box.bottom },
      { part: "e", x: box.right, y: midY },
      { part: "w", x: box.left, y: midY },
    ];
  }

  /**
   * What is under a spot: a handle (corners win), a side, or the inside, with how far away it is. The inside only
   * counts once the rectangle is selected, so a drag that starts on a big zone still pans the chart.
   */
  hit(x: number, y: number, reach: number, selected: boolean, paneWidth: number): { part: RectPart; distance: number; bonus: number } | null {
    const found = this.bounds();
    if (!found) return null;
    const { box } = found;
    const right = this.extendRight ? Math.max(paneWidth, box.right) : box.right;
    let best: { part: RectPart; distance: number; bonus: number } | null = null;
    const consider = (part: RectPart, distance: number, limit: number, bonus = 0) => {
      if (distance > limit) return;
      if (!best || distance - bonus < best.distance - best.bonus) best = { part, distance, bonus };
    };
    const grab = Math.max(reach, HANDLE_GRAB_PX);
    for (const handle of this.handles(box)) {
      consider(handle.part, Math.hypot(x - handle.x, y - handle.y), grab, handle.part.length === 2 ? 1100 : 1000); // corners before sides
    }
    const within = (value: number, low: number, high: number) => (value < low ? low - value : value > high ? value - high : 0);
    consider("n", Math.hypot(within(x, box.left, right), y - box.top), reach);
    consider("s", Math.hypot(within(x, box.left, right), y - box.bottom), reach);
    consider("w", Math.hypot(x - box.left, within(y, box.top, box.bottom)), reach);
    if (!this.extendRight) consider("e", Math.hypot(x - box.right, within(y, box.top, box.bottom)), reach);
    if (selected && x >= box.left && x <= right && y >= box.top && y <= box.bottom) consider("body", reach * 0.9, reach);
    return best;
  }

  private readonly renderer: IPrimitivePaneRenderer = {
    draw: (target) => {
      const found = this.bounds();
      if (!found) return;
      const { box } = found;
      (target as unknown as Surface).useMediaCoordinateSpace(({ context, mediaSize }) => {
        const right = this.extendRight ? Math.max(mediaSize.width, box.right) : box.right;
        context.save();
        context.globalAlpha = this.style.fillOpacity ?? DEFAULT_FILL_OPACITY;
        context.fillStyle = this.style.fill ?? this.style.color;
        context.fillRect(box.left, box.top, right - box.left, box.bottom - box.top);
        context.globalAlpha = 1;

        const { color, width, line } = this.style;
        context.strokeStyle = color;
        context.lineWidth = width + (this.selected ? 1 : 0);
        context.lineJoin = "round";
        context.setLineDash(DASH[line].map((length) => length * (line === "dotted" ? Math.max(1, width / 2) : 1)));
        context.beginPath();
        if (this.extendRight) {
          context.moveTo(right, box.top); // open on the right: it goes on past the edge
          context.lineTo(box.left, box.top);
          context.lineTo(box.left, box.bottom);
          context.lineTo(right, box.bottom);
        } else {
          context.rect(box.left, box.top, box.right - box.left, box.bottom - box.top);
        }
        context.stroke();

        if (this.label) {
          // The name of a marked box (a gap or a block), in its own colour, inside the top-left corner.
          context.setLineDash([]);
          context.font = "600 11px system-ui, sans-serif";
          context.textBaseline = "top";
          context.fillStyle = this.style.color;
          context.fillText(this.label, box.left + 6, box.top + 5, Math.max(0, right - box.left - 12));
        }

        if (this.selected || this.hovered) {
          context.setLineDash([]);
          context.lineWidth = 2;
          context.fillStyle = "#ffffff";
          for (const handle of this.handles(box)) {
            context.beginPath();
            context.arc(handle.x, handle.y, HANDLE_RADIUS, 0, Math.PI * 2);
            context.fill();
            context.stroke();
          }
        }
        context.restore();
      });
    },
  };

  private readonly paneView: IPrimitivePaneView = { zOrder: () => "top", renderer: () => this.renderer };

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }
}
