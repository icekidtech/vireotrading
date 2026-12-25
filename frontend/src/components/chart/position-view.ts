import { formatPrice } from "@/lib/precision";
import type { ISeriesPrimitiveAxisView } from "lightweight-charts";
import { distanceToLine, readableTextOn, type DrawingStyle } from "@/lib/drawings";
import { positionStats, type PositionData } from "@/lib/position";
import { Shape, type Hit } from "./fib-shapes";
import { HANDLE_GRAB_PX, drawHandles } from "./fib";

const PROFIT = "#2ebd85";
const LOSS = "#f6465d";
const money = { format: formatPrice }; // always with the decimals of the market on screen

/** The parts of a position that can be grabbed: its target, stop and entry lines, its right edge, and (once selected) the inside. */
export type PositionPart = "target" | "stop" | "entry" | "width" | "body";
export const POSITION_PARTS: readonly string[] = ["target", "stop", "entry", "width"];
export const isPositionPart = (part: string): part is Exclude<PositionPart, "body"> => POSITION_PARTS.includes(part);

/** Where the pieces of a position are on screen. */
interface Layout {
  left: number;
  right: number;
  entryY: number;
  stopY: number;
  targetY: number;
}

/** A long or short position: a green box up to the target, a red box down to the stop, and the reward-to-risk ratio on the entry line. */
export class PositionView extends Shape {
  private data: PositionData | null = null;
  private axisViews: ISeriesPrimitiveAxisView[] = [];

  constructor(axis: ConstructorParameters<typeof Shape>[0]) {
    super(axis);
    const view = (color: string, price: () => number | null): ISeriesPrimitiveAxisView => {
      const y = () => {
        const value = price();
        return value === null || !this.series ? null : (this.series.priceToCoordinate(value) as number | null);
      };
      return {
        coordinate: () => y() ?? -1000,
        visible: () => y() !== null,
        text: () => {
          const value = price();
          return value === null ? "" : money.format(value);
        },
        textColor: () => readableTextOn(color),
        backColor: () => color,
      };
    };
    this.axisViews = [
      view(PROFIT, () => this.data?.targetPrice ?? null),
      view("#8a98a2", () => this.data?.entry.price ?? null),
      view(LOSS, () => this.data?.stopPrice ?? null),
    ];
  }

  set(data: PositionData, style: DrawingStyle, selected: boolean, hovered = false): void {
    this.data = data;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.redraw?.();
  }

  private layout(): Layout | null {
    if (!this.data || !this.series) return null;
    const entry = this.screen(this.data.entry);
    const end = this.screen({ time: this.data.endTime, price: this.data.entry.price });
    const stopY = this.series.priceToCoordinate(this.data.stopPrice);
    const targetY = this.series.priceToCoordinate(this.data.targetPrice);
    if (!entry || !end || stopY === null || targetY === null) return null;
    return { left: entry.x, right: Math.max(end.x, entry.x + 2), entryY: entry.y, stopY: stopY as number, targetY: targetY as number };
  }

  protected paint(context: CanvasRenderingContext2D): void {
    const at = this.layout();
    const data = this.data;
    if (!at || !data) return;
    const stats = positionStats(data);
    const width = at.right - at.left;
    const opacity = this.style.fillOpacity ?? 0.18;

    const zone = (top: number, bottom: number, color: string) => {
      context.globalAlpha = opacity;
      context.fillStyle = color;
      context.fillRect(at.left, Math.min(top, bottom), width, Math.abs(bottom - top));
      context.globalAlpha = 1;
      context.strokeStyle = color;
      context.lineWidth = this.selected ? 2 : 1;
      context.strokeRect(at.left, Math.min(top, bottom), width, Math.abs(bottom - top));
    };
    zone(at.entryY, at.targetY, PROFIT);
    zone(at.entryY, at.stopY, LOSS);

    // The entry line, in the drawing's own colour.
    context.strokeStyle = this.style.color;
    context.lineWidth = this.style.width + (this.selected ? 1 : 0);
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(at.left, at.entryY);
    context.lineTo(at.right, at.entryY);
    context.stroke();

    // Words: what the target and stop are worth, and the ratio.
    context.font = "600 11px system-ui, sans-serif";
    context.textBaseline = "middle";
    context.fillStyle = "#ffffff";
    /** The longest wording that fits the box's width: the full one, then a short one, then nothing. */
    const fit = (...options: string[]) => options.find((text) => context.measureText(text).width <= width - 16) ?? null;
    const label = (options: string[], y: number, height: number, towards: 1 | -1) => {
      const text = fit(...options);
      if (!text) return;
      const room = Math.abs(height) >= 18;
      context.fillText(text, at.left + 8, room ? y + (towards * Math.abs(height)) / 2 : y + towards * 10);
    };
    const up = data.targetPrice >= data.entry.price ? "+" : "−";
    const down = data.stopPrice <= data.entry.price ? "−" : "+";
    label(
      [`Target ${money.format(data.targetPrice)} (${up}${stats.rewardPercent.toFixed(2)}%)`, `Target ${up}${stats.rewardPercent.toFixed(2)}%`, `${up}${stats.rewardPercent.toFixed(1)}%`],
      at.entryY,
      at.targetY - at.entryY,
      at.targetY < at.entryY ? -1 : 1,
    );
    label(
      [`Stop ${money.format(data.stopPrice)} (${down}${stats.riskPercent.toFixed(2)}%)`, `Stop ${down}${stats.riskPercent.toFixed(2)}%`, `${down}${stats.riskPercent.toFixed(1)}%`],
      at.entryY,
      at.stopY - at.entryY,
      at.stopY < at.entryY ? -1 : 1,
    );
    const ratio = fit(`R:R ${stats.ratio.toFixed(2)}`, stats.ratio.toFixed(2));
    if (ratio) {
      context.textAlign = "right";
      context.fillText(ratio, at.right - 8, at.entryY - 9);
      context.textAlign = "left";
    }

    if (this.selected || this.hovered) {
      const mid = at.left + width / 2;
      context.strokeStyle = this.style.color;
      drawHandles(context, [{ at: { x: mid, y: at.targetY } }, { at: { x: mid, y: at.stopY } }, { at: { x: at.left, y: at.entryY } }, { at: { x: at.right, y: at.entryY } }]);
    }
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.axisViews;
  }

  /** What is under a spot: a handle, an edge, or (once selected) the inside, with how far away it is. */
  hit(x: number, y: number, reach: number, selected: boolean): Hit<PositionPart> | null {
    const at = this.layout();
    if (!at) return null;
    let best: Hit<PositionPart> | null = null;
    const consider = (part: PositionPart, distance: number, limit: number, bonus = 0) => {
      if (distance > limit) return;
      if (!best || distance - bonus < best.distance - best.bonus) best = { part, distance, bonus };
    };
    const mid = (at.left + at.right) / 2;
    const grab = Math.max(reach, HANDLE_GRAB_PX);
    const spot = (px: number, py: number) => Math.hypot(x - px, y - py);
    consider("target", spot(mid, at.targetY), grab, 1000);
    consider("stop", spot(mid, at.stopY), grab, 1000);
    consider("entry", spot(at.left, at.entryY), grab, 1000);
    consider("width", spot(at.right, at.entryY), grab, 1000);
    const along = (y0: number) => distanceToLine(x, y, at.left, y0, at.right, y0);
    consider("target", along(at.targetY), reach);
    consider("stop", along(at.stopY), reach);
    consider("entry", along(at.entryY), reach);
    consider("width", distanceToLine(x, y, at.right, Math.min(at.targetY, at.stopY), at.right, Math.max(at.targetY, at.stopY)), reach);
    const inside = x >= at.left && x <= at.right && y >= Math.min(at.targetY, at.stopY) && y <= Math.max(at.targetY, at.stopY);
    if (selected && inside) consider("body", reach * 0.9, reach);
    return best;
  }
}
