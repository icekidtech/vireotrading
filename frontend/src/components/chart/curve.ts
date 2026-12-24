import type { DrawingStyle, Point } from "@/lib/drawings";
import { distanceToLine } from "@/lib/drawings";
import { drawHandles, HANDLE_GRAB_PX } from "./fib";
import { Shape, type Hit } from "./fib-shapes";
import type { Screen } from "./trend-line";

/** A curve from A to B that passes through C: a smooth arc. The middle handle sits on the curve, so dragging it bends the arc. */
export class CurveView extends Shape {
  private a: Point | null = null;
  private b: Point | null = null;
  private c: Point | null = null;

  set(a: Point, b: Point, c: Point, style: DrawingStyle, selected: boolean, hovered = false): void {
    this.a = a;
    this.b = b;
    this.c = c;
    this.style = style;
    this.selected = selected;
    this.hovered = hovered;
    this.redraw?.();
  }

  points(): { a: Screen; b: Screen; c: Screen } | null {
    const a = this.screen(this.a);
    const b = this.screen(this.b);
    const c = this.screen(this.c);
    return a && b && c ? { a, b, c } : null;
  }

  /** The arc as a line of spots. It is a quadratic curve whose control point is chosen so that it passes through C halfway along. */
  private path(spots: { a: Screen; b: Screen; c: Screen }): Screen[] {
    const control = { x: 2 * spots.c.x - (spots.a.x + spots.b.x) / 2, y: 2 * spots.c.y - (spots.a.y + spots.b.y) / 2 };
    const steps = 48;
    const along: Screen[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      along.push({
        x: u * u * spots.a.x + 2 * u * t * control.x + t * t * spots.b.x,
        y: u * u * spots.a.y + 2 * u * t * control.y + t * t * spots.b.y,
      });
    }
    return along;
  }

  protected paint(context: CanvasRenderingContext2D): void {
    const spots = this.points();
    if (!spots) return;
    const path = this.path(spots);
    this.useStroke(context);
    context.beginPath();
    context.moveTo(path[0]!.x, path[0]!.y);
    for (const spot of path) context.lineTo(spot.x, spot.y);
    context.stroke();
    if (this.selected || this.hovered) {
      context.strokeStyle = this.style.color;
      drawHandles(context, [{ at: spots.a }, { at: spots.b }, { at: spots.c }]);
    }
  }

  hit(x: number, y: number, reach: number): Hit<"a" | "b" | "c" | "body"> | null {
    const spots = this.points();
    if (!spots) return null;
    let best: Hit<"a" | "b" | "c" | "body"> | null = null;
    const consider = (part: "a" | "b" | "c" | "body", distance: number, limit: number, bonus = 0) => {
      if (distance > limit) return;
      if (!best || distance - bonus < best.distance - best.bonus) best = { part, distance, bonus };
    };
    const grab = Math.max(reach, HANDLE_GRAB_PX);
    for (const name of ["a", "b", "c"] as const) consider(name, Math.hypot(x - spots[name].x, y - spots[name].y), grab, 1000);
    const path = this.path(spots);
    for (let i = 0; i + 1 < path.length; i++) consider("body", distanceToLine(x, y, path[i]!.x, path[i]!.y, path[i + 1]!.x, path[i + 1]!.y), reach);
    return best;
  }
}
