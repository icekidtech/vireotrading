import type { Drawing, Point } from "./drawings";

// The long and short position tools: where to get in, where to give up, and where to take profit.

export type Side = "long" | "short";
export type PositionKind = "long-position" | "short-position";
export const isPositionKind = (kind: string): kind is PositionKind => kind === "long-position" || kind === "short-position";
export const sideOf = (kind: PositionKind): Side => (kind === "long-position" ? "long" : "short");

export interface PositionData {
  entry: Point;
  stopPrice: number;
  targetPrice: number;
  endTime: number;
}
export type PositionDrawing = Extract<Drawing, { kind: PositionKind }>;
export const isPositionDrawing = (drawing: Drawing): drawing is PositionDrawing => isPositionKind(drawing.kind);

/** The smallest step between two prices on both launch markets. */
export const TICK = 0.01;
/** A new position's target is this many times as far from the entry as its stop. */
export const DEFAULT_REWARD_TO_RISK = 2;

/** Whether the prices are the right way round for the side: a long wants stop < entry < target, a short the reverse. */
export function isOrdered(side: Side, entry: number, stop: number, target: number): boolean {
  return side === "long" ? stop < entry && entry < target : target < entry && entry < stop;
}

/** The stop, moved if need be to the right side of the entry (a hair away from it). */
export function clampStop(side: Side, entry: number, price: number): number {
  return side === "long" ? Math.min(price, round(entry - TICK)) : Math.max(price, round(entry + TICK));
}

/** The target, moved if need be to the right side of the entry (a hair away from it). */
export function clampTarget(side: Side, entry: number, price: number): number {
  return side === "long" ? Math.max(price, round(entry + TICK)) : Math.min(price, round(entry - TICK));
}

/** The entry, kept strictly between the stop and the target. */
export function clampEntry(stop: number, target: number, price: number): number {
  const low = Math.min(stop, target);
  const high = Math.max(stop, target);
  return Math.min(Math.max(price, round(low + TICK)), round(high - TICK));
}

export const round = (value: number) => Math.round(value * 100) / 100;

/** The numbers shown on a position: how far the stop and the target are, in price and in percent, and the reward-to-risk ratio. */
export function positionStats(data: PositionData) {
  const risk = Math.abs(data.entry.price - data.stopPrice);
  const reward = Math.abs(data.targetPrice - data.entry.price);
  return {
    risk,
    reward,
    riskPercent: (risk / data.entry.price) * 100,
    rewardPercent: (reward / data.entry.price) * 100,
    ratio: risk === 0 ? 0 : reward / risk,
  };
}
