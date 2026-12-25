import { breakoutRetest } from './content/breakout-retest.js';
import { fairValueGapRetracement } from './content/fair-value-gap-retracement.js';
import { fibonacciRetracementPullback } from './content/fibonacci-retracement-pullback.js';
import { supportResistanceBounce } from './content/support-resistance-bounce.js';
import { trendPullbackEma } from './content/trend-pullback-ema.js';
import type { Playbook } from './playbooks.schemas.js';

/** Every playbook, in the order they are listed. Adding one is adding a file in content/ and a line here. */
export const PLAYBOOKS: readonly Playbook[] = [supportResistanceBounce, trendPullbackEma, breakoutRetest, fibonacciRetracementPullback, fairValueGapRetracement];
