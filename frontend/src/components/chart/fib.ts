import { formatPrice } from "@/lib/precision";
import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type { TimeAxis } from "@/lib/chart-time";
import { distanceToLine, fibExtensionPrice, fibPrice, readableTextOn, type DrawingStyle, type Point } from "@/lib/drawings";
import { pointToScreen, type Screen } from "./trend-line";

type Chart = IChartApiBase<Time>;
type Series = ISeriesApi<"Candlestick">;

/** The colour of each level's line, label and shaded band. */
export const FIB_COLORS: Record<number, string> = {
  0: "#8a98a2",
  0.236: "#f6465d",
  0.25: "#f6465d",
  0.382: "#ff9f43",
  0.5: "#2ebd85",
  0.618: "#0f969c",
  0.65: "#0f969c",
  0.705: "#4a90ff",
  0.75: "#4a90ff",
  0.786: "#4a90ff",
  0.886: "#a56bff",
  1: "#8a98a2",
  1.272: "#f5c542",
  1.414: "#ff9f43",
  1.618: "#f5c542",
  2: "#f6465d",
  2.618: "#a56bff",
  3.618: "#4a90ff",
  4.236: "#2ebd85",
};
export const colorOf = (level: number) => FIB_COLORS[level] ?? "#8a98a2";

const priceFormat = { format: formatPrice }; // always with the decimals of the market on screen
const DASH: Record<DrawingStyle["line"], number[]> = { solid: [], dashed: [8, 6], dotted: [2, 5] };
const HANDLE_RADIUS = 5;
export const HANDLE_GRAB_PX = 9;

interface Surface {
  useMediaCoordinateSpace<T>(callback: (scope: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => T): T;
}

interface Row {
  level: number;
  y: number;
  price: number;
}

/** Shaded bands between neighbouring levels, then each level's line with its ratio and price. */
function drawLevels(context: CanvasRenderingContext2D, rows: Row[], left: number, right: number, style: DrawingStyle, selected: boolean) {
  for (let i = 0; i + 1 < rows.length; i++) {
    context.globalAlpha = 0.08;
    context.fillStyle = colorOf(rows[i + 1]!.level);
    context.fillRect(left, rows[i]!.y, right - left, rows[i + 1]!.y - rows[i]!.y);
  }
  context.globalAlpha = 1;
  context.font = "11px system-ui, sans-serif";
  context.textBaseline = "bottom";
  for (const { level, y, price } of rows) {
    const color = colorOf(level);
    context.strokeStyle = color;
    context.lineWidth = selected ? 2 : 1;
    context.setLineDash(DASH[style.line]);
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(right, y);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = color;
    context.fillText(`${level} (${priceFormat.format(price)})`, left + 4, y - 2);
  }
}

export function drawHandles(context: CanvasRenderingContext2D, spots: { at: Screen; name?: string }[]) {
  context.setLineDash([]);
  context.lineWidth = 2;
  for (const { at, name } of spots) {
    context.fillStyle = "#ffffff";
    context.beginPath();
    context.arc(at.x, at.y, HANDLE_RADIUS, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    if (name) {
      context.fillStyle = context.strokeStyle;
      context.font = "700 11px system-ui, sans-serif";
      context.textBaseline = "bottom";
      context.fillText(name, at.x + 8, at.y - 6);
    }
  }
}

/** A price-axis label for one level of a drawing. */
function axisViewFor(level: number, price: () => number | null, y: () => number | null): ISeriesPrimitiveAxisView {
  const color = colorOf(level);
  return {
    coordinate: () => y() ?? -1000,
    visible: () => y() !== null,
    text: () => {
      const value = price();
      return value === null ? "" : priceFormat.format(value);
    },
    textColor: () => readableTextOn(color),
    backColor: () => color,
  };
}

/** A Fibonacci retracement: a level line for each chosen ratio between two points, shaded between neighbours, with a price label. */
export class FibView implements ISeriesPrimitive<Time> {
  private chart: Chart | null = null;
  private series: Series | null = null;
  private redraw: (() => void) | null = null;
  private start: Point | null = null;
  private end: Point | null = null;
  private levels: readonly number[] = [];
  private style: DrawingStyle = { color: "#f5c542", width: 2, line: "solid" };
  private selected = false;
  private hovered = false;
  private extendRight = false;
  private axisViews: ISeriesPrimitiveAxisView[] = [];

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

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean, hovered = false, levels: readonly number[] = [], extendRight = false): void {
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.extendRight = extendRight;
    if (levels !== this.levels || this.axisViews.length !== levels.length) {
      this.levels = levels;
      // The chart caches this list by reference, so a new list whenever the levels change.
      this.axisViews = levels.map((level) =>
        axisViewFor(
          level,
          () => (this.start && this.end ? fibPrice(this.start, this.end, level) : null),
          () => (this.series && this.start && this.end ? (this.series.priceToCoordinate(fibPrice(this.start, this.end, level)) as number | null) : null),
        ),
      );
    }
    this.redraw?.();
  }

  /** Where the two points are on screen now. */
  ends(): { start: Screen; end: Screen } | null {
    if (!this.chart || !this.series || !this.start || !this.end) return null;
    const start = pointToScreen(this.chart, this.series, this.axis(), this.start);
    const end = pointToScreen(this.chart, this.series, this.axis(), this.end);
    return start && end ? { start, end } : null;
  }

  private readonly renderer: IPrimitivePaneRenderer = {
    draw: (target) => {
      const ends = this.ends();
      const series = this.series;
      if (!ends || !series || !this.start || !this.end) return;
      const left = Math.min(ends.start.x, ends.end.x);
      const rows: Row[] = this.levels
        .flatMap((level) => {
          const price = fibPrice(this.start!, this.end!, level);
          const y = series.priceToCoordinate(price);
          return y === null ? [] : [{ level, y: y as number, price }];
        })
        .sort((a, b) => a.y - b.y);

      (target as unknown as Surface).useMediaCoordinateSpace(({ context, mediaSize }) => {
        const right = this.extendRight ? Math.max(mediaSize.width, Math.max(ends.start.x, ends.end.x)) : Math.max(ends.start.x, ends.end.x);
        context.save();
        drawLevels(context, rows, left, right, this.style, this.selected);

        // The line between the two points, in the drawing's own colour.
        context.strokeStyle = this.style.color;
        context.lineWidth = this.style.width + (this.selected ? 1 : 0);
        context.setLineDash([5, 5]);
        context.beginPath();
        context.moveTo(ends.start.x, ends.start.y);
        context.lineTo(ends.end.x, ends.end.y);
        context.stroke();
        if (this.selected || this.hovered) drawHandles(context, [{ at: ends.start }, { at: ends.end }]);
        context.restore();
      });
    },
  };

  private readonly paneView: IPrimitivePaneView = { zOrder: () => "top", renderer: () => this.renderer };

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.axisViews;
  }

  /** Distance, in pixels, from a spot to the nearest level line or to the line between the points. Null when off screen. */
  distanceTo(x: number, y: number, paneWidth: number): number | null {
    const ends = this.ends();
    const series = this.series;
    if (!ends || !series || !this.start || !this.end) return null;
    const left = Math.min(ends.start.x, ends.end.x);
    const right = this.extendRight ? Math.max(paneWidth, Math.max(ends.start.x, ends.end.x)) : Math.max(ends.start.x, ends.end.x);
    let best = Infinity;
    for (const level of this.levels) {
      const lineY = series.priceToCoordinate(fibPrice(this.start, this.end, level));
      if (lineY === null) continue;
      const dx = x < left ? left - x : x > right ? x - right : 0;
      best = Math.min(best, Math.hypot(dx, y - lineY));
    }
    return best === Infinity ? null : best;
  }
}

/** The parts of a Fibonacci extension that can be grabbed: its three points, and the drawing itself. */
export type ExtensionPart = "a" | "b" | "c" | "body";
export const EXTENSION_PARTS: readonly string[] = ["a", "b", "c"];
export const isExtensionPoint = (part: string): part is "a" | "b" | "c" => EXTENSION_PARTS.includes(part);

/**
 * A Fibonacci extension (trend-based): the move from A to B, then where price pulled back to (C). Each level is C
 * plus that move times the ratio, so level 1 is a move the same size as the first, and the rest are targets beyond it.
 */
export class FibExtensionView implements ISeriesPrimitive<Time> {
  private chart: Chart | null = null;
  private series: Series | null = null;
  private redraw: (() => void) | null = null;
  private a: Point | null = null;
  private b: Point | null = null;
  private c: Point | null = null;
  private levels: readonly number[] = [];
  private style: DrawingStyle = { color: "#f5c542", width: 2, line: "solid" };
  private selected = false;
  private hovered = false;
  private extendRight = false;
  private axisViews: ISeriesPrimitiveAxisView[] = [];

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

  /** `levels` may be empty while the drawing is still being placed: only the lines between the points show then. */
  set(a: Point, b: Point, c: Point, style: DrawingStyle, selected: boolean, hovered = false, levels: readonly number[] = [], extendRight = false): void {
    this.a = a;
    this.b = b;
    this.c = c;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.extendRight = extendRight;
    if (levels !== this.levels || this.axisViews.length !== levels.length) {
      this.levels = levels;
      this.axisViews = levels.map((level) =>
        axisViewFor(
          level,
          () => (this.a && this.b && this.c ? fibExtensionPrice(this.a, this.b, this.c, level) : null),
          () => (this.series && this.a && this.b && this.c ? (this.series.priceToCoordinate(fibExtensionPrice(this.a, this.b, this.c, level)) as number | null) : null),
        ),
      );
    }
    this.redraw?.();
  }

  /** Where the three points are on screen now. */
  points(): { a: Screen; b: Screen; c: Screen } | null {
    if (!this.chart || !this.series || !this.a || !this.b || !this.c) return null;
    const axis = this.axis();
    const a = pointToScreen(this.chart, this.series, axis, this.a);
    const b = pointToScreen(this.chart, this.series, axis, this.b);
    const c = pointToScreen(this.chart, this.series, axis, this.c);
    return a && b && c ? { a, b, c } : null;
  }

  /** The level lines run between the two later points (B and C), or on to the right edge of the chart when that is switched on. */
  private span(spots: { b: Screen; c: Screen }, paneWidth: number): { left: number; right: number } {
    const left = Math.min(spots.b.x, spots.c.x);
    const base = Math.max(spots.b.x, spots.c.x);
    // Ends at its own points; only if B and C are almost above each other is it given a little width, so it can be seen.
    return { left, right: this.extendRight ? Math.max(paneWidth, base) : Math.max(base, left + 60) };
  }

  private readonly renderer: IPrimitivePaneRenderer = {
    draw: (target) => {
      const spots = this.points();
      const series = this.series;
      if (!spots || !series || !this.a || !this.b || !this.c) return;
      const rows: Row[] = this.levels
        .flatMap((level) => {
          const price = fibExtensionPrice(this.a!, this.b!, this.c!, level);
          const y = series.priceToCoordinate(price);
          return y === null ? [] : [{ level, y: y as number, price }];
        })
        .sort((a, b) => a.y - b.y);

      (target as unknown as Surface).useMediaCoordinateSpace(({ context, mediaSize }) => {
        context.save();
        const { left, right } = this.span(spots, mediaSize.width);
        drawLevels(context, rows, left, right, this.style, this.selected);

        context.strokeStyle = this.style.color;
        context.lineWidth = this.style.width + (this.selected ? 1 : 0);
        context.setLineDash([5, 5]);
        context.beginPath();
        context.moveTo(spots.a.x, spots.a.y);
        context.lineTo(spots.b.x, spots.b.y);
        context.lineTo(spots.c.x, spots.c.y);
        context.stroke();
        if (this.selected || this.hovered) drawHandles(context, [{ at: spots.a, name: "A" }, { at: spots.b, name: "B" }, { at: spots.c, name: "C" }]);
        context.restore();
      });
    },
  };

  private readonly paneView: IPrimitivePaneView = { zOrder: () => "top", renderer: () => this.renderer };

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.axisViews;
  }

  /** What is under a spot: one of the three points (they win), or the drawing (a level line or the lines between the points). */
  hit(x: number, y: number, reach: number, paneWidth: number): { part: ExtensionPart; distance: number; bonus: number } | null {
    const spots = this.points();
    const series = this.series;
    if (!spots || !series || !this.a || !this.b || !this.c) return null;
    let best: { part: ExtensionPart; distance: number; bonus: number } | null = null;
    const consider = (part: ExtensionPart, distance: number, limit: number, bonus = 0) => {
      if (distance > limit) return;
      if (!best || distance - bonus < best.distance - best.bonus) best = { part, distance, bonus };
    };
    const grab = Math.max(reach, HANDLE_GRAB_PX);
    for (const name of ["a", "b", "c"] as const) consider(name, Math.hypot(x - spots[name].x, y - spots[name].y), grab, 1000);
    consider("body", distanceToLine(x, y, spots.a.x, spots.a.y, spots.b.x, spots.b.y), reach);
    consider("body", distanceToLine(x, y, spots.b.x, spots.b.y, spots.c.x, spots.c.y), reach);
    const { left, right } = this.span(spots, paneWidth);
    for (const level of this.levels) {
      const lineY = series.priceToCoordinate(fibExtensionPrice(this.a, this.b, this.c, level));
      if (lineY === null) continue;
      const dx = x < left ? left - x : x > right ? x - right : 0;
      consider("body", Math.hypot(dx, y - lineY), reach);
    }
    return best;
  }
}
