import type { Playbook } from '../playbooks.schemas.js';

export const fairValueGapRetracement: Playbook = {
  id: 'fair-value-gap-retracement',
  title: 'Fair value gap retracement',
  summary: 'After a strong move leaves a gap between candles, look for price to return into the gap before it continues.',
  level: 'advanced',
  style: 'price-action',
  direction: 'both',
  markets: ['forex', 'metal', 'crypto'],
  timeframes: ['15m', '1h', '4h'],
  idea: [
    'A fair value gap is a pattern of three candles. In a rise, the high of the first candle is below the low of the third, and the middle candle moved so fast that no trading took place in between. The area between them is the gap.',
    'Some traders treat the gap as an imbalance that price often returns to, at least partly, before continuing. This is a pattern observed on charts, not a law. Many gaps are filled completely and price keeps going, and many are never revisited.',
    'The playbook uses the gap as a defined place to enter, with a stop on the other side of it, and only in the direction of the larger trend.',
  ],
  setup: [
    'On a 15-minute to 4-hour chart, find a strong move made of large candles. Mark the gap with the Fair value gap tool.',
    'Check the larger trend on a higher timeframe. Take only the gaps that go with it: bullish gaps in an uptrend, bearish gaps in a downtrend.',
    'Ignore gaps that are tiny next to the recent candles, and gaps that have already been traded through.',
  ],
  entry: [
    'Wait for price to come back and enter the gap. Do not place an order before it has formed and price has pulled back.',
    'Common entry points are the near edge of the gap or its middle. A candle that reacts inside the gap and closes back in the trend direction is better evidence than a touch alone.',
  ],
  stop: [
    'Place the stop beyond the far side of the gap, or beyond the swing point that began the move, with a buffer.',
    'If price closes through the whole gap, the idea has failed. Do not wait for it to come back.',
  ],
  target: [
    'The first target is the extreme of the move that created the gap.',
    'Require at least twice the risk to the first target; gaps near the end of a long move rarely offer it.',
  ],
  checklist: [
    'Was the gap made by a strong move with large candles?',
    'Does it go with the trend on the higher timeframe?',
    'Is it still unfilled, with no candle having closed through it?',
    'Is the target at least twice the distance to the stop?',
    'Have I waited for price to return, rather than guessing where it will?',
  ],
  risks: [
    'Marking gaps is subjective. Two people can draw different gaps on the same chart.',
    'In choppy markets gaps appear everywhere and mean little.',
    'Price can run through the gap without pausing, especially around news.',
  ],
  mistakes: [
    'Marking every small gap and then trading all of them.',
    'Trading against the larger trend because the gap looked perfect.',
    'Entering with no sign of a reaction.',
  ],
  tools: ['Fair value gap', 'Horizontal line', 'Long position', 'Short position'],
  practiseOn: 'GBPUSD',
  author: { name: 'Vireo Learning', kind: 'house' },
  reviewedAt: '2026-12-25',
};
