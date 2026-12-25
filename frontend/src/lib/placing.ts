import {
  boxLook,
  DEFAULT_FIB_CHANNEL_LEVELS,
  DEFAULT_FIB_CIRCLE_LEVELS,
  DEFAULT_FIB_EXTENSION_LEVELS,
  DEFAULT_FIB_FAN_LEVELS,
  DEFAULT_FIB_LEVELS,
  DEFAULT_FIB_TIME_ZONE_NUMBERS,
  DEFAULT_FILL_OPACITY,
  type Drawing,
  type DrawingKind,
  type DrawingStyle,
  type Point,
} from "./drawings";
import { priceTick } from "./precision";
import { clampStop, DEFAULT_REWARD_TO_RISK, round, sideOf } from "./position";

// How a drawing that takes several clicks is made from the spots clicked.

/** The drawings made with more than one click, and how many clicks they take. */
export const CLICKS = {
  "trend-line": 2,
  "extended-line": 2,
  ray: 2,
  "fib-retracement": 2,
  "fib-extension": 3,
  "fib-channel": 3,
  curve: 3,
  "fib-fan": 2,
  "fib-time-zones": 2,
  "fib-circles": 2,
  "fib-spiral": 2,
  rectangle: 2,
  fvg: 2,
  "breaker-block": 2,
  "long-position": 2,
  "short-position": 2,
} as const satisfies Partial<Record<DrawingKind, number>>;
export type MultiClickKind = keyof typeof CLICKS;
export const isMultiClickKind = (kind: string): kind is MultiClickKind => kind in CLICKS;
export const clicksFor = (kind: MultiClickKind): number => CLICKS[kind];

interface Base {
  id: string;
  symbol: string;
  style: DrawingStyle;
}

/**
 * The drawing for the spots clicked so far. With fewer spots than the tool needs (while it is being placed, with the
 * pointer as the last one), the last spot stands in for the rest and the levels are left out, so only its outline shows.
 */
export function buildDrawing(kind: MultiClickKind, spots: Point[], base: Base, preview = false, barSeconds = 3600): Drawing {
  const needed = clicksFor(kind);
  const filled = [...spots];
  while (filled.length < needed) filled.push(filled.at(-1)!);
  const [first, second, third] = filled as [Point, Point, Point];
  const unfinished = preview && spots.length < needed;
  const levels = (defaults: readonly number[]) => (unfinished ? [] : [...defaults]);

  switch (kind) {
    case "long-position":
    case "short-position": {
      // First click: the entry. Second click: the stop (and, if it is further right, where the box ends). The target is set at twice the risk.
      const side = sideOf(kind);
      const stopPrice = clampStop(side, first.price, second.price);
      const risk = Math.abs(first.price - stopPrice);
      const targetPrice = Math.max(round(side === "long" ? first.price + risk * DEFAULT_REWARD_TO_RISK : first.price - risk * DEFAULT_REWARD_TO_RISK), priceTick());
      const endTime = second.time > first.time + barSeconds ? second.time : first.time + 20 * barSeconds;
      return { ...base, kind, data: { entry: first, stopPrice, targetPrice, endTime } };
    }
    case "fib-extension":
      return { ...base, kind, data: { a: first, b: second, c: third, levels: levels(DEFAULT_FIB_EXTENSION_LEVELS), extendRight: false } };
    case "curve": {
      // Start, end, then a point the curve passes through. Until the third click it is straight: the middle point is halfway.
      const middle = spots.length >= 3 ? third : { time: Math.round((first.time + second.time) / 2), price: round((first.price + second.price) / 2) };
      return { ...base, kind, data: { a: first, b: second, c: middle } };
    }
    case "fib-channel":
      return { ...base, kind, data: { a: first, b: second, c: third, levels: levels(DEFAULT_FIB_CHANNEL_LEVELS), extendRight: false } };
    case "fib-retracement":
      return { ...base, kind, data: { start: first, end: second, levels: [...DEFAULT_FIB_LEVELS] } };
    case "fib-fan":
      return { ...base, kind, data: { start: first, end: second, levels: [...DEFAULT_FIB_FAN_LEVELS], extendRight: false } };
    case "fib-time-zones":
      return { ...base, kind, data: { start: first, end: second, levels: [...DEFAULT_FIB_TIME_ZONE_NUMBERS] } };
    case "fib-circles":
      return { ...base, kind, data: { start: first, end: second, levels: [...DEFAULT_FIB_CIRCLE_LEVELS] } };
    case "fib-spiral":
      return { ...base, kind, data: { start: first, end: second } };
    case "rectangle":
      return { ...base, kind, style: { ...base.style, fill: base.style.color, fillOpacity: DEFAULT_FILL_OPACITY }, data: { start: first, end: second } };
    case "fvg":
    case "breaker-block":
      return { ...base, kind, style: boxLook(kind, "bullish"), data: { start: first, end: second, extendRight: false, bias: "bullish" } };
    default:
      return { ...base, kind, data: { start: first, end: second } };
  }
}
