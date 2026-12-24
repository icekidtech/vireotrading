import type { IChartApiBase, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, Time } from "lightweight-charts";
import type { TimeAxis } from "@/lib/chart-time";
import { distanceToLine, type DrawingStyle, type Point } from "@/lib/drawings";
import { colorOf, drawHandles, HANDLE_GRAB_PX } from "./fib";
import { pointToScreen, type Screen } from "./trend-line";

// The Fibonacci tools that are not a set of horizontal levels: a channel, a fan, time zones, circles and a spiral.
// Each is a "primitive" the chart draws on its own canvas, from two or three points.

type Chart = IChartApiBase<Time>;
type Series = ISeriesApi<"Candlestick">;

const DASH: Record<DrawingStyle["line"], number[]> = { solid: [], dashed: [8, 6], dotted: [2, 5] };
const GOLDEN = (1 + Math.sqrt(5)) / 2;

interface Surface {
  useMediaCoordinateSpace<T>(callback: (scope: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => T): T;
}

/** What is under a spot: a part of a drawing, how far away, and how strongly it should win over its neighbours. */
export interface Hit<Part extends string> {
  part: Part;
  distance: number;
  bonus: number;
}

/** What every one of these drawings needs: the chart, the series, a way to redraw, and the screen spot of a point. */
export abstract class Shape implements ISeriesPrimitive<Time> {
  protected chart: Chart | null = null;
  protected series: Series | null = null;
  protected redraw: (() => void) | null = null;
  protected style: DrawingStyle = { color: "#f5c542", width: 2, line: "solid" };
  protected selected = false;
  protected hovered = false;

  constructor(protected readonly axis: () => TimeAxis) {}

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

  protected screen(point: Point | null): Screen | null {
    return point && this.chart && this.series ? pointToScreen(this.chart, this.series, this.axis(), point) : null;
  }

  protected abstract paint(context: CanvasRenderingContext2D, size: { width: number; height: number }): void;

  private readonly renderer: IPrimitivePaneRenderer = {
    draw: (target) => {
      (target as unknown as Surface).useMediaCoordinateSpace(({ context, mediaSize }) => {
        context.save();
        this.paint(context, mediaSize);
        context.restore();
      });
    },
  };

  private readonly paneView: IPrimitivePaneView = { zOrder: () => "top", renderer: () => this.renderer };

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  protected useStroke(context: CanvasRenderingContext2D, color = this.style.color, width = this.style.width) {
    context.strokeStyle = color;
    context.lineWidth = width + (this.selected ? 1 : 0);
    context.lineCap = "round";
    context.setLineDash(DASH[this.style.line].map((length) => length * (this.style.line === "dotted" ? Math.max(1, width / 2) : 1)));
  }
}

/** A point far along a direction from a start: far enough to leave the canvas, which clips the rest. */
function farAlong(from: Screen, through: Screen, size: { width: number; height: number }): Screen {
  const dx = through.x - from.x;
  const dy = through.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const reach = ((size.width + size.height) * 3) / length;
  return { x: from.x + dx * reach, y: from.y + dy * reach };
}

// ---------------------------------------------------------------------------------------------------------------

/** Fibonacci channel: a line through A and B, with parallel lines beside it, spaced by how far C is from the line. */
export class FibChannelView extends Shape {
  private a: Point | null = null;
  private b: Point | null = null;
  private c: Point | null = null;
  private levels: readonly number[] = [];
  private extendRight = false;

  set(a: Point, b: Point, c: Point, style: DrawingStyle, selected: boolean, hovered = false, levels: readonly number[] = [], extendRight = false): void {
    this.a = a;
    this.b = b;
    this.c = c;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.levels = levels;
    this.extendRight = extendRight;
    this.redraw?.();
  }

  points(): { a: Screen; b: Screen; c: Screen } | null {
    const a = this.screen(this.a);
    const b = this.screen(this.b);
    const c = this.screen(this.c);
    return a && b && c ? { a, b, c } : null;
  }

  /** How far C is, vertically, from the line through A and B: the size of one level step. */
  private step(spots: { a: Screen; b: Screen; c: Screen }): number {
    const run = spots.b.x - spots.a.x;
    if (Math.abs(run) < 1e-6) return 0;
    const lineY = spots.a.y + ((spots.b.y - spots.a.y) * (spots.c.x - spots.a.x)) / run;
    return spots.c.y - lineY;
  }

  /** Each level's line as two screen spots: where it starts at A's side, and where it ends (at B's side, or far on if it carries on). */
  private lines(spots: { a: Screen; b: Screen; c: Screen }, size: { width: number; height: number }) {
    const step = this.step(spots);
    return [...this.levels]
      .sort((x, y) => x - y)
      .map((level) => {
        const from = { x: spots.a.x, y: spots.a.y + step * level };
        const through = { x: spots.b.x, y: spots.b.y + step * level };
        return { level, from, through, to: this.extendRight ? farAlong(from, through, size) : through };
      });
  }

  protected paint(context: CanvasRenderingContext2D, size: { width: number; height: number }): void {
    const spots = this.points();
    if (!spots) return;
    const lines = this.lines(spots, size);
    // Shading between neighbouring lines.
    for (let i = 0; i + 1 < lines.length; i++) {
      const upper = lines[i]!;
      const lower = lines[i + 1]!;
      context.globalAlpha = 0.07;
      context.fillStyle = colorOf(lower.level);
      context.beginPath();
      context.moveTo(upper.from.x, upper.from.y);
      context.lineTo(upper.to.x, upper.to.y);
      context.lineTo(lower.to.x, lower.to.y);
      context.lineTo(lower.from.x, lower.from.y);
      context.closePath();
      context.fill();
    }
    context.globalAlpha = 1;
    context.font = "11px system-ui, sans-serif";
    context.textBaseline = "bottom";
    for (const line of lines) {
      this.useStroke(context, colorOf(line.level), 1);
      context.lineWidth = this.selected ? 2 : 1;
      context.beginPath();
      context.moveTo(line.from.x, line.from.y);
      context.lineTo(line.to.x, line.to.y);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = colorOf(line.level);
      context.fillText(String(line.level), line.through.x + 6, line.through.y - 3);
    }
    // The line the channel is built on, in the drawing's own colour.
    context.strokeStyle = this.style.color;
    context.lineWidth = this.style.width + (this.selected ? 1 : 0);
    context.setLineDash([5, 5]);
    context.beginPath();
    context.moveTo(spots.a.x, spots.a.y);
    context.lineTo(spots.b.x, spots.b.y);
    context.stroke();
    if (this.selected || this.hovered) drawHandles(context, [{ at: spots.a, name: "A" }, { at: spots.b, name: "B" }, { at: spots.c, name: "C" }]);
  }

  hit(x: number, y: number, reach: number, paneWidth: number): Hit<"a" | "b" | "c" | "body"> | null {
    const spots = this.points();
    if (!spots) return null;
    let best: Hit<"a" | "b" | "c" | "body"> | null = null;
    const consider = (part: "a" | "b" | "c" | "body", distance: number, limit: number, bonus = 0) => {
      if (distance > limit) return;
      if (!best || distance - bonus < best.distance - best.bonus) best = { part, distance, bonus };
    };
    const grab = Math.max(reach, HANDLE_GRAB_PX);
    for (const name of ["a", "b", "c"] as const) consider(name, Math.hypot(x - spots[name].x, y - spots[name].y), grab, 1000);
    for (const line of this.lines(spots, { width: paneWidth, height: paneWidth })) {
      consider("body", distanceToLine(x, y, line.from.x, line.from.y, line.through.x, line.through.y, this.extendRight ? "end" : "none"), reach);
    }
    return best;
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** Fibonacci speed resistance fan: lines from the first point through levels of the move to the second point's moment. */
export class FibFanView extends Shape {
  private start: Point | null = null;
  private end: Point | null = null;
  private levels: readonly number[] = [];
  private extendRight = false;

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean, hovered = false, levels: readonly number[] = [], extendRight = false): void {
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.levels = levels;
    this.extendRight = extendRight;
    this.redraw?.();
  }

  ends(): { start: Screen; end: Screen } | null {
    const start = this.screen(this.start);
    const end = this.screen(this.end);
    return start && end ? { start, end } : null;
  }

  /** The spot each line passes through: at the second point's moment, a level of the way from the first point's price to the second's. */
  private rays(spots: { start: Screen; end: Screen }) {
    return [...this.levels]
      .sort((x, y) => x - y)
      .map((level) => ({ level, target: { x: spots.end.x, y: spots.start.y + (spots.end.y - spots.start.y) * level } }));
  }

  protected paint(context: CanvasRenderingContext2D, size: { width: number; height: number }): void {
    const spots = this.ends();
    if (!spots) return;
    const rays = this.rays(spots);
    const reachOf = (target: Screen) => (this.extendRight ? farAlong(spots.start, target, size) : target);
    for (let i = 0; i + 1 < rays.length; i++) {
      context.globalAlpha = 0.07;
      context.fillStyle = colorOf(rays[i + 1]!.level);
      context.beginPath();
      context.moveTo(spots.start.x, spots.start.y);
      context.lineTo(reachOf(rays[i]!.target).x, reachOf(rays[i]!.target).y);
      context.lineTo(reachOf(rays[i + 1]!.target).x, reachOf(rays[i + 1]!.target).y);
      context.closePath();
      context.fill();
    }
    context.globalAlpha = 1;
    context.font = "11px system-ui, sans-serif";
    context.textBaseline = "middle";
    for (const { level, target } of rays) {
      this.useStroke(context, colorOf(level), 1);
      context.lineWidth = this.selected ? 2 : 1;
      const to = reachOf(target);
      context.beginPath();
      context.moveTo(spots.start.x, spots.start.y);
      context.lineTo(to.x, to.y);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = colorOf(level);
      context.fillText(String(level), target.x + 6, target.y);
    }
    // The vertical edge the lines are measured against.
    context.strokeStyle = this.style.color;
    context.lineWidth = 1;
    context.setLineDash([3, 4]);
    context.beginPath();
    context.moveTo(spots.end.x, spots.start.y);
    context.lineTo(spots.end.x, spots.end.y);
    context.stroke();
    if (this.selected || this.hovered) {
      context.strokeStyle = this.style.color;
      drawHandles(context, [{ at: spots.start }, { at: spots.end }]);
    }
  }

  distanceTo(x: number, y: number): number | null {
    const spots = this.ends();
    if (!spots) return null;
    let best = Infinity;
    for (const { target } of this.rays(spots)) {
      best = Math.min(best, distanceToLine(x, y, spots.start.x, spots.start.y, target.x, target.y, this.extendRight ? "end" : "none"));
    }
    return best === Infinity ? null : best;
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** Fibonacci time zones: a vertical line at each Fibonacci number of candles from the first point, the second point being one. */
export class FibTimeZonesView extends Shape {
  private start: Point | null = null;
  private end: Point | null = null;
  private levels: readonly number[] = [];

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean, hovered = false, levels: readonly number[] = []): void {
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.levels = levels;
    this.redraw?.();
  }

  ends(): { start: Screen; end: Screen } | null {
    const start = this.screen(this.start);
    const end = this.screen(this.end);
    return start && end ? { start, end } : null;
  }

  /** Where each zone's line is, from the left edge. */
  private columns(spots: { start: Screen; end: Screen }) {
    const unit = spots.end.x - spots.start.x;
    return [...this.levels].sort((x, y) => x - y).map((level) => ({ level, x: spots.start.x + unit * level }));
  }

  protected paint(context: CanvasRenderingContext2D, size: { width: number; height: number }): void {
    const spots = this.ends();
    if (!spots || Math.abs(spots.end.x - spots.start.x) < 1) return;
    const columns = this.columns(spots);
    context.font = "600 11px system-ui, sans-serif";
    context.textBaseline = "top";
    for (const { level, x } of columns) {
      if (x < -1 || x > size.width + 1) continue;
      this.useStroke(context, this.style.color, 1);
      context.lineWidth = this.selected ? 2 : 1;
      context.globalAlpha = 0.85;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, size.height);
      context.stroke();
      context.setLineDash([]);
      context.globalAlpha = 1;
      context.fillStyle = this.style.color;
      context.fillText(String(level), x + 4, 4);
    }
    context.strokeStyle = this.style.color;
    context.lineWidth = 1;
    context.setLineDash([3, 4]);
    context.beginPath();
    context.moveTo(spots.start.x, spots.start.y);
    context.lineTo(spots.end.x, spots.end.y);
    context.stroke();
    if (this.selected || this.hovered) drawHandles(context, [{ at: spots.start }, { at: spots.end }]);
  }

  distanceTo(x: number): number | null {
    const spots = this.ends();
    if (!spots || Math.abs(spots.end.x - spots.start.x) < 1) return null;
    let best = Infinity;
    for (const column of this.columns(spots)) best = Math.min(best, Math.abs(x - column.x));
    return best === Infinity ? null : best;
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** Fibonacci circles: circles around the middle of two points; the circle for level 1 runs through both of them. */
export class FibCirclesView extends Shape {
  private start: Point | null = null;
  private end: Point | null = null;
  private levels: readonly number[] = [];

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean, hovered = false, levels: readonly number[] = []): void {
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.levels = levels;
    this.redraw?.();
  }

  ends(): { start: Screen; end: Screen } | null {
    const start = this.screen(this.start);
    const end = this.screen(this.end);
    return start && end ? { start, end } : null;
  }

  private circles(spots: { start: Screen; end: Screen }) {
    const center = { x: (spots.start.x + spots.end.x) / 2, y: (spots.start.y + spots.end.y) / 2 };
    const base = Math.hypot(spots.end.x - spots.start.x, spots.end.y - spots.start.y) / 2;
    return { center, rings: [...this.levels].sort((a, b) => a - b).map((level) => ({ level, radius: base * level })) };
  }

  protected paint(context: CanvasRenderingContext2D): void {
    const spots = this.ends();
    if (!spots) return;
    const { center, rings } = this.circles(spots);
    context.font = "11px system-ui, sans-serif";
    context.textBaseline = "bottom";
    for (const { level, radius } of rings) {
      if (radius < 0.5) continue;
      const color = colorOf(level);
      context.globalAlpha = 0.05;
      context.fillStyle = color;
      context.beginPath();
      context.arc(center.x, center.y, radius, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      this.useStroke(context, color, 1);
      context.lineWidth = this.selected ? 2 : 1;
      context.beginPath();
      context.arc(center.x, center.y, radius, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = color;
      context.fillText(String(level), center.x + radius + 4, center.y - 2);
    }
    context.strokeStyle = this.style.color;
    context.lineWidth = 1;
    context.setLineDash([3, 4]);
    context.beginPath();
    context.moveTo(spots.start.x, spots.start.y);
    context.lineTo(spots.end.x, spots.end.y);
    context.stroke();
    if (this.selected || this.hovered) drawHandles(context, [{ at: spots.start }, { at: spots.end }]);
  }

  distanceTo(x: number, y: number): number | null {
    const spots = this.ends();
    if (!spots) return null;
    const { center, rings } = this.circles(spots);
    const away = Math.hypot(x - center.x, y - center.y);
    let best = Infinity;
    for (const { radius } of rings) best = Math.min(best, Math.abs(away - radius));
    return best === Infinity ? null : best;
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** Fibonacci spiral: a golden spiral that grows by the golden ratio every quarter turn, from the first point through the second. */
export class FibSpiralView extends Shape {
  private start: Point | null = null;
  private end: Point | null = null;
  private clockwise = false;

  set(start: Point, end: Point, style: DrawingStyle, selected: boolean, hovered = false, clockwise = false): void {
    this.start = start;
    this.end = end;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.clockwise = clockwise;
    this.redraw?.();
  }

  ends(): { start: Screen; end: Screen } | null {
    const start = this.screen(this.start);
    const end = this.screen(this.end);
    return start && end ? { start, end } : null;
  }

  /** The spiral as a line of spots: in towards the centre, and out until it leaves a canvas of this size. */
  private path(spots: { start: Screen; end: Screen }, reach: number): Screen[] {
    const dx = spots.end.x - spots.start.x;
    const dy = spots.end.y - spots.start.y;
    const radius = Math.hypot(dx, dy);
    if (radius < 1) return [];
    const heading = Math.atan2(dy, dx);
    const turn = this.clockwise ? 1 : -1;
    const grow = (2 * Math.log(GOLDEN)) / Math.PI; // the radius grows by the golden ratio every quarter turn
    const outward = Math.min(Math.log(Math.max(reach / radius, 1.5)) / grow, 6 * Math.PI);
    const inward = 4 * Math.PI;
    const spotsOut: Screen[] = [];
    for (let t = -inward; t <= outward; t += 0.06) {
      const r = radius * Math.exp(grow * t);
      spotsOut.push({ x: spots.start.x + r * Math.cos(heading + turn * t), y: spots.start.y + r * Math.sin(heading + turn * t) });
    }
    return spotsOut;
  }

  protected paint(context: CanvasRenderingContext2D, size: { width: number; height: number }): void {
    const spots = this.ends();
    if (!spots) return;
    const path = this.path(spots, Math.hypot(size.width, size.height) * 2);
    if (path.length > 1) {
      this.useStroke(context);
      context.beginPath();
      context.moveTo(path[0]!.x, path[0]!.y);
      for (const spot of path) context.lineTo(spot.x, spot.y);
      context.stroke();
    }
    context.strokeStyle = this.style.color;
    context.lineWidth = 1;
    context.setLineDash([3, 4]);
    context.beginPath();
    context.moveTo(spots.start.x, spots.start.y);
    context.lineTo(spots.end.x, spots.end.y);
    context.stroke();
    if (this.selected || this.hovered) drawHandles(context, [{ at: spots.start }, { at: spots.end }]);
  }

  distanceTo(x: number, y: number, paneWidth: number): number | null {
    const spots = this.ends();
    if (!spots) return null;
    const path = this.path(spots, paneWidth * 3);
    let best = Infinity;
    for (let i = 0; i + 1 < path.length; i++) best = Math.min(best, distanceToLine(x, y, path[i]!.x, path[i]!.y, path[i + 1]!.x, path[i + 1]!.y));
    return best === Infinity ? null : best;
  }
}
