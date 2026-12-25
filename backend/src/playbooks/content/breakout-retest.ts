import type { Playbook } from '../playbooks.schemas.js';

export const breakoutRetest: Playbook = {
  id: 'breakout-retest',
  title: 'Breakout and retest',
  summary: 'Wait for price to leave a range, then trade the pullback to the broken edge instead of chasing the first move.',
  level: 'intermediate',
  style: 'breakout',
  direction: 'both',
  markets: ['forex', 'metal', 'crypto'],
  timeframes: ['15m', '1h', '4h'],
  idea: [
    'When price has moved sideways between a clear top and bottom, a close beyond one edge can start a larger move. The first move is often fast, and buying into it means a poor entry and a distant stop.',
    'Price frequently comes back to test the edge it just broke. An old resistance becomes support (or an old support becomes resistance). Entering on that test gives a closer stop and a better ratio, and it avoids many false breakouts, because a breakout that never retests is simply skipped.',
  ],
  setup: [
    'Find a range with a clear top and bottom that price has touched several times, or that has lasted many hours. Mark it with the Rectangle tool.',
    'Know which edge is the likely one. A range after a rise often breaks upward, and the reverse after a fall, but this is a tendency and not a rule.',
    'Check the next level beyond the range. There must be room to run.',
  ],
  entry: [
    'Wait for a candle to close beyond the edge. A wick through the edge is not a breakout.',
    'Then wait for price to come back to the edge. Do not chase the move.',
    'Enter when the test holds: a candle that rejects the edge and closes back in the direction of the breakout. If price never comes back, there is no trade.',
  ],
  stop: [
    'Place the stop beyond the retest extreme, or back inside the range. A close back inside the range means the breakout has failed.',
    'Leave a small buffer for the spread, so a brief spike does not take you out.',
  ],
  target: [
    'A common first target is the height of the range projected from the broken edge.',
    'Another is the next major level. Take whichever is closer, and trail the stop behind new swing points if you hold on.',
  ],
  checklist: [
    'Was the range clear, with several touches on each side?',
    'Did a candle close beyond the edge, not just wick through it?',
    'Did the retest hold, with a rejection candle in the breakout direction?',
    'Is the next level at least 1.5 times my risk away?',
    'On the larger timeframe, is the breakout going with the trend, or into a wall?',
  ],
  risks: [
    'False breakouts are common. Price closes outside the range, then returns inside it within a few candles.',
    'A retest can be violent. In fast markets price can run through the edge and take the stop before the bounce.',
    'Thin trading hours and news releases make edges unreliable.',
  ],
  mistakes: [
    'Entering on the first spike beyond the edge.',
    'Using a range that is only a few candles old.',
    'Placing the stop inside the range because it looks tighter.',
  ],
  tools: ['Rectangle', 'Horizontal line', 'Long position', 'Short position', 'Volume (crypto only)'],
  practiseOn: 'BTCUSD',
  author: { name: 'Vireo Learning', kind: 'house' },
  reviewedAt: '2026-12-25',
};
