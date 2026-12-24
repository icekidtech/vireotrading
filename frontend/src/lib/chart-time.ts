// Drawings are anchored to a moment in time (UTC seconds), not to a candle, so they mean the same on every timeframe.
// The chart positions things by candle number ("logical index"), so these turn a moment into a position between
// candles and back. Past the newest or oldest candle they continue at the width of one candle.

export interface TimeAxis {
  /** The candles on the chart, oldest first. Only their times are used. */
  candles: readonly { time: number }[];
  /** How long one candle lasts on this timeframe. */
  barSeconds: number;
}

/** The position (in candles, fractions allowed) of a moment. Null when the chart has no candles. */
export function timeToLogical(axis: TimeAxis, time: number): number | null {
  const { candles, barSeconds } = axis;
  const n = candles.length;
  if (n === 0) return null;
  const first = candles[0]!.time;
  const last = candles[n - 1]!.time;
  if (time <= first) return (time - first) / barSeconds;
  if (time >= last) return n - 1 + (time - last) / barSeconds;
  let low = 0;
  let high = n - 1; // candles[low].time <= time < candles[high].time
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (candles[mid]!.time <= time) low = mid;
    else high = mid;
  }
  const from = candles[low]!.time;
  return low + (time - from) / (candles[high]!.time - from);
}

/** The moment (whole seconds) at a position in candles. Null when the chart has no candles. */
export function logicalToTime(axis: TimeAxis, logical: number): number | null {
  const { candles, barSeconds } = axis;
  const n = candles.length;
  if (n === 0) return null;
  const first = candles[0]!.time;
  const last = candles[n - 1]!.time;
  if (logical <= 0) return Math.round(first + logical * barSeconds);
  if (logical >= n - 1) return Math.round(last + (logical - (n - 1)) * barSeconds);
  const low = Math.floor(logical);
  const from = candles[low]!.time;
  return Math.round(from + (logical - low) * (candles[low + 1]!.time - from));
}
