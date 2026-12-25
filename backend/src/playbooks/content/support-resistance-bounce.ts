import type { Playbook } from '../playbooks.schemas.js';

export const supportResistanceBounce: Playbook = {
  id: 'support-resistance-bounce',
  title: 'Support and resistance bounce',
  summary: 'Trade the reaction when price returns to a level where it has turned before, with a stop just beyond the level.',
  level: 'beginner',
  style: 'reversal',
  direction: 'both',
  markets: ['forex', 'metal', 'crypto'],
  timeframes: ['15m', '1h', '4h', '1d'],
  idea: [
    'Markets tend to react at prices where many traders have acted before. A price where buyers repeatedly stepped in is called support; one where sellers repeatedly stepped in is resistance.',
    'The playbook does not predict that a level will hold. It waits for price to arrive at a level, waits for evidence that the level is being respected this time, and places the stop on the other side of the level, so the trade is wrong quickly and cheaply when it is wrong.',
    'Levels are zones, not exact lines: price usually reacts within a small band around them.',
  ],
  setup: [
    'On a 1-hour or 4-hour chart, mark the prices where price turned at least twice. Use the Horizontal line tool, or the Rectangle tool to mark a zone that covers the wicks and the bodies.',
    'Keep only the few levels closest to the current price. A chart with ten lines helps nobody.',
    'Note the larger trend. A bounce from support in an uptrend, or from resistance in a downtrend, goes with the trend and is usually the better trade.',
  ],
  entry: [
    'Wait for price to reach the zone. Do not buy or sell just because it is "near".',
    'Wait for a confirmation candle: a long wick that pokes into the zone and is rejected, or a candle that closes clearly back away from the level.',
    'Enter when that candle closes, or at the open of the next one. Never enter inside a candle that has not closed.',
  ],
  stop: [
    'Place the stop just beyond the far side of the zone, past the wick extreme, with a small buffer for the spread.',
    'If the stop would have to be very far away to be safe, skip the trade or use a smaller position. Do not squeeze the stop inside the zone to make the ratio look better.',
  ],
  target: [
    'Aim for the nearest opposite level, or at least 1.5 times the distance you are risking.',
    'Some traders close half the position at 1 times the risk and move the stop to the entry price. That lowers the risk, and it also lowers the profit when the trade runs.',
  ],
  checklist: [
    'Has price turned at this zone at least twice before?',
    'Did a candle close away from the zone, confirming the reaction?',
    'Is there room of at least 1.5 times my risk before the next opposite level?',
    'Is a major news release due soon? (See the News page.)',
    'Is my risk on this trade within the limit I set for myself?',
  ],
  risks: [
    'Levels fail. Price can break through a zone and keep going, and the stop is there for exactly that.',
    'Around news releases and in thin markets, prices jump past stops and the fill can be worse than planned.',
    'A zone drawn after the fact always looks perfect. Judge it only with the candles that were on the chart at the time.',
  ],
  mistakes: [
    'Drawing too many levels, so every candle seems to be at one.',
    'Entering before the confirmation candle closes.',
    'Moving the stop further away once the trade goes against you.',
  ],
  tools: ['Horizontal line', 'Rectangle', 'Long position', 'Short position'],
  practiseOn: 'EURUSD',
  author: { name: 'Vireo Learning', kind: 'house' },
  reviewedAt: '2026-12-25',
};
