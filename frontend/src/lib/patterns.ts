import { boxLook, type Bias, type Drawing } from "./drawings";
import type { Candle } from "./market";
import { roundPrice } from "./drawings";

// Automatic pattern marking: fixed rules over the candles on the chart. No model and no server call, so the same
// candles always give the same marks. Pass finished candles only: a candle still being formed can change the answer.

export type PatternKind = "fvg" | "breaker-block";

export interface Pattern {
  kind: PatternKind;
  bias: Bias;
  /** When the zone begins: the first candle of a gap, or the order block's own candle. */
  time: number;
  top: number;
  bottom: number;
}

export const ATR_PERIOD = 14;
/** A gap narrower than this share of the average candle range is noise. */
export const MIN_GAP_ATR = 0.25;
/** Candles on each side that must not go past a high or low for it to count as a swing. */
export const SWING_STRENGTH = 2;
/** The most marks of each kind and direction, newest first, so the chart stays readable. */
export const MAX_PER_GROUP = 3;

/** The average true range of the candles ending at `index`, or null when there are not enough before it. */
function atrAt(candles: Candle[], index: number): number | null {
  if (index < ATR_PERIOD) return null;
  let sum = 0;
  for (let i = index - ATR_PERIOD + 1; i <= index; i++) {
    const { high, low } = candles[i]!;
    const before = candles[i - 1]!.close;
    sum += Math.max(high - low, Math.abs(high - before), Math.abs(low - before));
  }
  return sum / ATR_PERIOD;
}

interface Zone {
  time: number;
  top: number;
  bottom: number;
}

/**
 * Bullish fair value gaps: the third candle's low is above the first candle's high. The gap is at least MIN_GAP_ATR of
 * the average range before it (measured up to the first candle, so the impulse itself does not raise the bar). It is
 * filled, and dropped, once a later candle closes below it; a wick into it or through it does not count.
 */
function bullishGaps(candles: Candle[]): Zone[] {
  const zones: Zone[] = [];
  // Walking backwards, `lowestClose` is the lowest close after the candle that completes the gap.
  let lowestClose = Infinity;
  for (let i = candles.length - 1; i >= 2; i--) {
    const first = candles[i - 2]!;
    const bottom = first.high;
    const top = candles[i]!.low;
    const atr = atrAt(candles, i - 2);
    if (atr !== null && top > bottom && top - bottom >= MIN_GAP_ATR * atr && lowestClose >= bottom) {
      zones.push({ time: first.time, top, bottom });
    }
    lowestClose = Math.min(lowestClose, candles[i]!.close);
  }
  return zones;
}

function isSwing(candles: Candle[], index: number, side: "low" | "high"): boolean {
  const value = candles[index]![side];
  for (let step = 1; step <= SWING_STRENGTH; step++) {
    const before = candles[index - step]![side];
    const after = candles[index + step]![side];
    if (side === "low" ? before <= value || after < value : before >= value || after > value) return false;
  }
  return true;
}

/**
 * Bullish breaker blocks, in four steps:
 * 1. a candle closes below a swing low (structure breaks downwards);
 * 2. the order block is the last up candle at or before the highest point of the move that broke it;
 * 3. a later candle closes above that block's high, which turns it into a breaker (now support);
 * 4. it is dropped once a later candle closes below the block's low.
 * The zone is the order block candle's full range, wicks included.
 */
function bullishBreakers(candles: Candle[]): Zone[] {
  const blocks = new Map<number, Zone>();
  for (let swing = SWING_STRENGTH; swing < candles.length - SWING_STRENGTH; swing++) {
    if (!isSwing(candles, swing, "low")) continue;
    const level = candles[swing]!.low;
    let broke = swing + SWING_STRENGTH + 1;
    while (broke < candles.length && candles[broke]!.close >= level) broke++;
    if (broke >= candles.length) continue;

    let peak = swing;
    for (let i = swing + 1; i < broke; i++) if (candles[i]!.high > candles[peak]!.high) peak = i;
    let block = peak;
    while (block > swing && candles[block]!.close <= candles[block]!.open) block--;
    const candle = candles[block]!;
    if (candle.close <= candle.open || blocks.has(block)) continue;

    let flipped = broke + 1;
    while (flipped < candles.length && candles[flipped]!.close <= candle.high) flipped++;
    if (flipped >= candles.length) continue;
    if (candles.slice(flipped + 1).some((later) => later.close < candle.low)) continue;

    blocks.set(block, { time: candle.time, top: candle.high, bottom: candle.low });
  }
  return [...blocks.values()];
}

/** The candles upside down, so each bearish rule is the bullish one read in a mirror. */
const mirror = (candles: Candle[]): Candle[] => candles.map((c) => ({ time: c.time, open: -c.open, high: -c.low, low: -c.high, close: -c.close }));

/** Every open gap and breaker block on these candles (oldest first), newest mark first. */
export function findPatterns(candles: Candle[]): Pattern[] {
  const mirrored = mirror(candles);
  const newest = (zones: Zone[]) => zones.sort((a, b) => b.time - a.time).slice(0, MAX_PER_GROUP);
  const up = (kind: PatternKind, zones: Zone[]): Pattern[] => newest(zones).map((z) => ({ kind, bias: "bullish", ...z }));
  const down = (kind: PatternKind, zones: Zone[]): Pattern[] => newest(zones).map((z) => ({ kind, bias: "bearish", time: z.time, top: -z.bottom, bottom: -z.top }));

  return [
    ...up("fvg", bullishGaps(candles)),
    ...down("fvg", bullishGaps(mirrored)),
    ...up("breaker-block", bullishBreakers(candles)),
    ...down("breaker-block", bullishBreakers(mirrored)),
  ].sort((a, b) => b.time - a.time);
}

/**
 * A mark as the ordinary box drawing it becomes when kept: it can be moved, restyled and deleted like any other. The
 * zone is still open, so it carries on to the right edge.
 */
export function patternDrawing(pattern: Pattern, { id, symbol, endTime }: { id: string; symbol: string; endTime: number }): Extract<Drawing, { kind: PatternKind }> {
  return {
    id,
    symbol,
    kind: pattern.kind,
    data: {
      start: { time: pattern.time, price: roundPrice(pattern.top) },
      end: { time: endTime, price: roundPrice(pattern.bottom) },
      bias: pattern.bias,
      extendRight: true,
    },
    style: boxLook(pattern.kind, pattern.bias),
  };
}

/** Whether this mark is already on the chart as a saved drawing, so it is not offered twice. */
export function isAlreadyDrawn(pattern: Pattern, drawings: Drawing[]): boolean {
  return drawings.some(
    (d) =>
      d.kind === pattern.kind &&
      d.data.start.time === pattern.time &&
      d.data.start.price === roundPrice(pattern.top) &&
      d.data.end.price === roundPrice(pattern.bottom),
  );
}
