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
import { logicalToTime, timeToLogical, type TimeAxis } from "@/lib/chart-time";
import { roundPrice } from "@/lib/precision";
import { readableTextOn, type DrawingStyle, type Extension, type Point } from "@/lib/drawings";

// The drawings the chart's own price lines can't make: lines between two points (a segment, a ray, a line that
// continues both ways), and vertical lines. Each is a "primitive" the chart draws on its own canvas.

/** A spot on the chart, in pixels from its top-left corner. */
export interface Screen {
  x: number;
  y: number;
}

type Chart = IChartApiBase<Time>;
type Series = ISeriesApi<"Candlestick">;

/** Where a moment and a price are on screen now. Null while the chart can't say (no candles yet, or scrolled out of reach). */
export function pointToScreen(chart: Chart, series: Series, axis: TimeAxis, point: Point): Screen | null {
  const x = timeToX(chart, axis, point.time);
  const y = series.priceToCoordinate(point.price);
  return x === null || y === null ? null : { x, y };
}

/** Where a moment is, from the left edge. */
export function timeToX(chart: Chart, axis: TimeAxis, time: number): number | null {
  const logical = timeToLogical(axis, time);
  return logical === null ? null : chart.timeScale().logicalToCoordinate(logical as never);
}

/** The moment at a distance from the left edge. */
export function xToTime(chart: Chart, axis: TimeAxis, x: number): number | null {
  const logical = chart.timeScale().coordinateToLogical(x);
  const time = logical === null ? null : logicalToTime(axis, logical);
  return time === null || time < 0 ? null : time;
}

/** The moment and price at a spot on screen. */
export function screenToPoint(chart: Chart, series: Series, axis: TimeAxis, x: number, y: number): Point | null {
  const time = xToTime(chart, axis, x);
  const price = series.coordinateToPrice(y);
  if (time === null || price === null || price <= 0) return null;
  return { time, price: roundPrice(price) };
}

const DASH: Record<DrawingStyle["line"], number[]> = { solid: [], dashed: [8, 6], dotted: [2, 5] };
const HANDLE_RADIUS = 5;
export const HANDLE_GRAB_PX = 9;

interface Surface {
  useMediaCoordinateSpace<T>(callback: (scope: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => T): T;
}

function stroke(context: CanvasRenderingContext2D, style: DrawingStyle, selected: boolean) {
  const { color, width, line } = style;
  context.strokeStyle = color;
  context.lineWidth = width + (selected ? 1 : 0);
  context.lineCap = "round";
  context.setLineDash(DASH[line].map((length) => length * (line === "dotted" ? Math.max(1, width / 2) : 1)));
}

/** A line between two points, drawn as a segment, or continuing past its second end, or past both. Handles show while selected. */
export class TrendLineView implements ISeriesPrimitive<Time> {
  private chart: Chart | null = null;
  private series: Series | null = null;
  private redraw: (() => void) | null = null;
  private start: Point | null = null;
  private end: Point | null = null;
  private style: DrawingStyle = { color: "#f5c542", width: 2, line: "solid" };
  private selected = false;
  private hovered = false;

  constructor(
    private readonly axis: () => TimeAxis,
    private readonly extension: Extension = "none",
  ) {}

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

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean, hovered = false): void {
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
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
      (target as unknown as Surface).useMediaCoordinateSpace(({ context, mediaSize }) => {
        let { start, end } = ends;
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const length = Math.hypot(dx, dy);
        if (length > 0 && this.extension !== "none") {
          // Far enough to leave the canvas whichever way it points; the canvas clips the rest.
          const reach = ((mediaSize.width + mediaSize.height) * 2) / length;
          if (this.extension === "both") start = { x: start.x - dx * reach, y: start.y - dy * reach };
          end = { x: end.x + dx * reach, y: end.y + dy * reach };
        }
        context.save();
        stroke(context, this.style, this.selected);
        context.beginPath();
        context.moveTo(start.x, start.y);
        context.lineTo(end.x, end.y);
        context.stroke();
        if (this.selected || this.hovered) {
          // Round handles at the two points: these are what you drag to redirect the line.
          context.setLineDash([]);
          context.lineWidth = 2;
          context.fillStyle = "#ffffff";
          for (const spot of [ends.start, ends.end]) {
            context.beginPath();
            context.arc(spot.x, spot.y, HANDLE_RADIUS, 0, Math.PI * 2);
            context.fill();
            context.stroke();
          }
        } else if (this.extension !== "none") {
          // A line that carries on past its points would look like any straight line: small dots mark the points it is built on.
          context.setLineDash([]);
          context.fillStyle = this.style.color;
          for (const spot of [ends.start, ends.end]) {
            context.beginPath();
            context.arc(spot.x, spot.y, 3, 0, Math.PI * 2);
            context.fill();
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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "24 Dec 14:00": the label on the time axis. UTC, like the chart. */
export function formatMoment(seconds: number): string {
  const date = new Date(seconds * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** A line from the top to the bottom of the chart at one moment, with its time shown on the time axis. */
export class VerticalLineView implements ISeriesPrimitive<Time> {
  private chart: Chart | null = null;
  private redraw: (() => void) | null = null;
  private time: number | null = null;
  private style: DrawingStyle = { color: "#f5c542", width: 2, line: "solid" };
  private selected = false;

  constructor(private readonly axis: () => TimeAxis) {}

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.redraw = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.redraw = null;
  }

  set(time: number, style: DrawingStyle, selected: boolean): void {
    this.time = time;
    this.style = style;
    this.selected = selected;
    this.redraw?.();
  }

  x(): number | null {
    return this.chart && this.time !== null ? timeToX(this.chart, this.axis(), this.time) : null;
  }

  private readonly renderer: IPrimitivePaneRenderer = {
    draw: (target) => {
      const x = this.x();
      if (x === null) return;
      (target as unknown as Surface).useMediaCoordinateSpace(({ context, mediaSize }) => {
        context.save();
        stroke(context, this.style, this.selected);
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, mediaSize.height);
        context.stroke();
        context.restore();
      });
    },
  };

  private readonly paneView: IPrimitivePaneView = { zOrder: () => "top", renderer: () => this.renderer };

  private readonly label: ISeriesPrimitiveAxisView = {
    coordinate: () => this.x() ?? -1000,
    visible: () => this.x() !== null,
    text: () => (this.time === null ? "" : formatMoment(this.time)),
    textColor: () => readableTextOn(this.style.color),
    backColor: () => this.style.color,
  };

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  timeAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return [this.label];
  }
}
