import type { Playbook } from '../playbooks.schemas.js';

export const fibonacciRetracementPullback: Playbook = {
  id: 'fibonacci-retracement-pullback',
  title: 'Fibonacci retracement pullback',
  summary: 'Measure the last strong move and look for the pullback to pause near the 50% to 61.8% levels.',
  level: 'intermediate',
  style: 'pullback',
  direction: 'both',
  markets: ['forex', 'metal', 'crypto'],
  timeframes: ['15m', '1h', '4h', '1d'],
  idea: [
    'After a strong move, price often retraces part of it before the trend resumes. Fibonacci retracement levels (38.2%, 50%, 61.8% and 78.6% of the move) are widely watched, so reactions near them are common, partly because so many people look at the same levels.',
    'The levels are not magic and they do not guarantee a bounce. They give a measured, objective area to wait for, a place for the stop, and targets. They work best when they line up with something else, such as an old support or resistance, or a moving average.',
  ],
  setup: [
    'Find a clear impulse move in a trend: a swing low to a swing high in an uptrend, or the reverse in a downtrend.',
    'Draw the Fib retracement tool from the start of the move to its end, and keep to the same swing points. Do not redraw until a level fits.',
    'Look for places where the 50% to 61.8% zone matches a horizontal level or a moving average.',
  ],
  entry: [
    'Wait for price to pull back into the 50% to 61.8% zone. A pullback that stops at 38.2% is stronger but gives fewer chances.',
    'Enter when price reacts: a rejection wick, or a candle closing back in the trend direction. A touch alone is not a signal.',
  ],
  stop: [
    'The conservative stop sits beyond the 78.6% level, or beyond the start of the move.',
    'A closer stop just beyond the 61.8% level gives a better ratio but is hit more often.',
    'A close beyond the start of the move cancels the idea.',
  ],
  target: [
    'The first target is the end of the move you measured (the 0% level).',
    'Beyond it, the Fib extension tool gives the 127.2% and 161.8% levels for traders holding for more.',
  ],
  checklist: [
    'Is the move I measured clear and in the direction of the larger trend?',
    'Have I drawn the retracement from the true start of the move, without adjusting it to fit?',
    'Is the zone I am entering supported by a second thing (a level or an average)?',
    'Did price show a reaction in the zone before I entered?',
    'Is the distance to the target at least 1.5 times my risk?',
  ],
  risks: [
    'A retracement deeper than 78.6% often means the trend is reversing, not pausing.',
    'Swing points are a matter of judgement, so two people draw different levels.',
    'Many levels sit close together, so almost any pullback seems to have "respected" one of them afterward.',
  ],
  mistakes: [
    'Redrawing the retracement until it fits where price turned.',
    'Entering on a touch of the level with no reaction.',
    'Trading counter-trend retracements of small moves.',
  ],
  tools: ['Fib retracement', 'Fib extension', 'Horizontal line', 'Moving average', 'Long position', 'Short position'],
  practiseOn: 'ETHUSD',
  author: { name: 'Vireo Learning', kind: 'house' },
  reviewedAt: '2026-12-25',
};
