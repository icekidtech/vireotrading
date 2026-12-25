import type { Playbook } from '../playbooks.schemas.js';

export const trendPullbackEma: Playbook = {
  id: 'trend-pullback-ema',
  title: 'Trend pullback to a moving average',
  summary: 'Trade with an established trend by entering when price pulls back to its moving averages and turns again.',
  level: 'beginner',
  style: 'pullback',
  direction: 'both',
  markets: ['forex', 'metal', 'crypto'],
  timeframes: ['15m', '1h', '4h', '1d'],
  idea: [
    'In a trend, price does not move in a straight line. It advances, pauses, pulls back, and advances again. A moving average follows the average price, so in a healthy trend the pullbacks often slow down near it.',
    'Entering after the pullback means you buy a dip in an uptrend (or sell a bounce in a downtrend), rather than buying the high. The idea is to take the trend\'s next push from a better price and with a closer stop.',
  ],
  setup: [
    'Add two moving averages from the Indicators panel, an exponential one of length 20 and another of length 50.',
    'An uptrend: price is making higher highs and higher lows, the 20 is above the 50, and both slope upward. A downtrend is the mirror image.',
    'If the averages are flat and tangled together, there is no trend to follow. Wait.',
  ],
  entry: [
    'Wait for price to pull back toward the area between the two averages.',
    'Enter when a candle closes back in the direction of the trend, for example a green candle closing above the 20 in an uptrend.',
    'A shallow, orderly pullback is better than a sudden drop made of large opposite candles, which can be a reversal.',
  ],
  stop: [
    'Place the stop beyond the pullback\'s extreme, which is the last swing low in an uptrend or swing high in a downtrend, with a small buffer.',
    'If price closes clearly beyond the 50, treat the trend as in doubt and do not add to the trade.',
  ],
  target: [
    'The previous swing high (or low) is the natural first target. Many traders also use a multiple of the risk, such as 2.',
    'To stay with a trend that keeps going, move the stop up (or down) behind each new swing low (or high).',
  ],
  checklist: [
    'Are both averages sloping in the same direction, with the faster one on the right side?',
    'Is price making a higher high and higher low (or the reverse) on this timeframe?',
    'Was the pullback orderly rather than a sharp reversal?',
    'Is there a strong level right in front of my entry that could stop the move?',
    'Is the stop beyond the pullback extreme, with a ratio of at least 1.5?',
  ],
  risks: [
    'Trends end. The pullback you take may be the start of a reversal, which is why the stop sits beyond its extreme.',
    'In a sideways market the averages cross again and again, and the playbook gives a string of small losses.',
    'Late entries into a trend that has already run a long way carry the most risk.',
  ],
  mistakes: [
    'Trading when the averages are flat.',
    'Entering every touch of the average without waiting for a candle to turn.',
    'Ignoring a close beyond the 50 as if nothing had changed.',
  ],
  tools: ['Moving average (EMA 20 and EMA 50)', 'Trend line', 'Long position', 'Short position'],
  practiseOn: 'XAUUSD',
  author: { name: 'Vireo Learning', kind: 'house' },
  reviewedAt: '2026-12-25',
};
