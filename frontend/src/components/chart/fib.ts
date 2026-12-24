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
import { fibPrice, readableTextOn, type DrawingStyle, type Point } from "@/lib/drawings";
import { pointToScreen, type Screen } from "./trend-line";

type Chart = IChartApiBase<Time>;
type Series = ISeriesApi<"Candlestick">;

/** The colour of each level's line, label and shaded band. */
export const FIB_COLORS: Record<number, string> = {
  0: "#8a98a2",
  0.236: "#f6465d",
  0.382: "#ff9f43",
  0.5: "#2ebd85",
  0.618: "#0f969c",
  0.65: "#0f969c",
  0.705: "#4a90ff",
  0.786: "#4a90ff",
  0.886: "#a56bff",
  1: "#8a98a2",
  1.272: "#f5c542",
  1.618: "#f5c542",
};

const priceFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DASH: Record<DrawingStyle["line"], number[]> = { solid: [], dashed: [8, 6], dotted: [2, 5] };

interface Surface {
  useMediaCoordinateSpace<T>(callback: (scope: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => T): T;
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

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean, hovered = false, levels: readonly number[] = []): void {
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    if (levels !== this.levels || this.axisViews.length !== levels.length) {
      this.levels = levels;
      // The chart caches this list by reference, so a new list whenever the levels change.
      this.axisViews = levels.map((level) => this.axisViewFor(level));
    }
    this.redraw?.();
  }

  private axisViewFor(level: number): ISeriesPrimitiveAxisView {
    const color = FIB_COLORS[level] ?? "#8a98a2";
    const y = () => (this.series && this.start && this.end ? this.series.priceToCoordinate(fibPrice(this.start, this.end, level)) : null);
    return {
      coordinate: () => y() ?? -1000,
      visible: () => y() !== null,
      text: () => (this.start && this.end ? priceFormat.format(fibPrice(this.start, this.end, level)) : ""),
      textColor: () => readableTextOn(color),
      backColor: () => color,
    };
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
      const right = Math.max(ends.start.x, ends.end.x);
      const rows = this.levels
        .flatMap((level) => {
          const y = series.priceToCoordinate(fibPrice(this.start!, this.end!, level));
          return y === null ? [] : [{ level, y: y as number }];
        })
        .sort((a, b) => a.y - b.y);

      (target as unknown as Surface).useMediaCoordinateSpace(({ context }) => {
        context.save();
        // Shaded bands between neighbouring levels.
        for (let i = 0; i + 1 < rows.length; i++) {
          context.globalAlpha = 0.08;
          context.fillStyle = FIB_COLORS[rows[i + 1]!.level] ?? "#8a98a2";
          context.fillRect(left, rows[i]!.y, right - left, rows[i + 1]!.y - rows[i]!.y);
        }
        context.globalAlpha = 1;

        // The level lines and their labels.
        context.font = "11px system-ui, sans-serif";
        context.textBaseline = "bottom";
        for (const { level, y } of rows) {
          const color = FIB_COLORS[level] ?? "#8a98a2";
          context.strokeStyle = color;
          context.lineWidth = this.selected ? 2 : 1;
          context.setLineDash(DASH[this.style.line]);
          context.beginPath();
          context.moveTo(left, y);
          context.lineTo(right, y);
          context.stroke();
          context.setLineDash([]);
          context.fillStyle = color;
          context.fillText(`${level} (${priceFormat.format(fibPrice(this.start!, this.end!, level))})`, left + 4, y - 2);
        }

        // The line between the two points, in the drawing's own colour.
        context.strokeStyle = this.style.color;
        context.lineWidth = this.style.width + (this.selected ? 1 : 0);
        context.setLineDash([5, 5]);
        context.beginPath();
        context.moveTo(ends.start.x, ends.start.y);
        context.lineTo(ends.end.x, ends.end.y);
        context.stroke();

        if (this.selected || this.hovered) {
          context.setLineDash([]);
          context.lineWidth = 2;
          context.fillStyle = "#ffffff";
          for (const spot of [ends.start, ends.end]) {
            context.beginPath();
            context.arc(spot.x, spot.y, 5, 0, Math.PI * 2);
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

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.axisViews;
  }

  /** Distance, in pixels, from a spot to the nearest level line or to the line between the points. Null when off screen. */
  distanceTo(x: number, y: number): number | null {
    const ends = this.ends();
    const series = this.series;
    if (!ends || !series || !this.start || !this.end) return null;
    const left = Math.min(ends.start.x, ends.end.x);
    const right = Math.max(ends.start.x, ends.end.x);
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

