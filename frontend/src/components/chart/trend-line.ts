import type { IChartApiBase, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, Time } from "lightweight-charts";
import { logicalToTime, timeToLogical, type TimeAxis } from "@/lib/chart-time";
import type { DrawingStyle, Point } from "@/lib/drawings";

/** A spot on the chart, in pixels from its top-left corner. */
export interface Screen {
  x: number;
  y: number;
}

type Chart = IChartApiBase<Time>;
type Series = ISeriesApi<"Candlestick">;

/** Where a moment and a price are on screen now. Null while the chart can't say (no candles yet, or scrolled out of reach). */
export function pointToScreen(chart: Chart, series: Series, axis: TimeAxis, point: Point): Screen | null {
  const logical = timeToLogical(axis, point.time);
  if (logical === null) return null;
  const x = chart.timeScale().logicalToCoordinate(logical as never);
  const y = series.priceToCoordinate(point.price);
  return x === null || y === null ? null : { x, y };
}

/** The moment and price at a spot on screen. */
export function screenToPoint(chart: Chart, series: Series, axis: TimeAxis, x: number, y: number): Point | null {
  const logical = chart.timeScale().coordinateToLogical(x);
  const price = series.coordinateToPrice(y);
  if (logical === null || price === null || price <= 0) return null;
  const time = logicalToTime(axis, logical);
  return time === null || time < 0 ? null : { time, price: Math.round(price * 100) / 100 };
}

const DASH: Record<DrawingStyle["line"], number[]> = { solid: [], dashed: [8, 6], dotted: [2, 5] };
const HANDLE_RADIUS = 5;
export const HANDLE_GRAB_PX = 9;

interface Surface {
  useMediaCoordinateSpace<T>(callback: (scope: { context: CanvasRenderingContext2D }) => T): T;
}

/** What the chart draws for one trend line: a segment between two points, with round handles at the ends while selected. */
export class TrendLineView implements ISeriesPrimitive<Time> {
  private chart: Chart | null = null;
  private series: Series | null = null;
  private redraw: (() => void) | null = null;
  private start: Point | null = null;
  private end: Point | null = null;
  private style: DrawingStyle = { color: "#f5c542", width: 2, line: "solid" };
  private selected = false;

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

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean): void {
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.redraw?.();
  }

  /** Where the two ends are on screen now. */
  ends(): { start: Screen; end: Screen } | null {
    if (!this.chart || !this.series || !this.start || !this.end) return null;
    const start = pointToScreen(this.chart, this.series, this.axis(), this.start);
    const end = pointToScreen(this.chart, this.series, this.axis(), this.end);
    return start && end ? { start, end } : null;
  }

  private readonly renderer: IPrimitivePaneRenderer = {
    draw: (target) => {
      const ends = this.ends();
      if (!ends) return;
      const { color, width, line } = this.style;
      (target as unknown as Surface).useMediaCoordinateSpace(({ context }) => {
        context.save();
        context.strokeStyle = color;
        context.lineWidth = width + (this.selected ? 1 : 0);
        context.lineCap = "round";
        context.setLineDash(DASH[line].map((length) => length * (line === "dotted" ? Math.max(1, width / 2) : 1)));
        context.beginPath();
        context.moveTo(ends.start.x, ends.start.y);
        context.lineTo(ends.end.x, ends.end.y);
        context.stroke();
        if (this.selected) {
          context.setLineDash([]);
          context.lineWidth = 2;
          context.fillStyle = "#ffffff";
          for (const spot of [ends.start, ends.end]) {
            context.beginPath();
            context.arc(spot.x, spot.y, HANDLE_RADIUS, 0, Math.PI * 2);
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
