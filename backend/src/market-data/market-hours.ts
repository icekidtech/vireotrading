import type { MarketSymbol } from './symbols.js';

// When each kind of market trades, worked out here from the clock: it costs no calls to a data provider.
//
//  - Crypto trades all the time.
//  - Currency pairs trade from Sunday 17:00 to Friday 17:00, New York time (which is 22:00 UTC in winter and 21:00 UTC in
//    summer: the week follows New York, so the UTC hour moves with its clocks).
//  - Spot gold trades the same week, and also stops for an hour every day, 17:00 to 18:00 New York time.
//
// Public holidays (Christmas Day, New Year's Day) are not modelled: the markets stay open then, only thinly.

const NEW_YORK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
const DAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const QUARTER_HOUR_MS = 15 * 60_000;
/** The look-ahead and look-back are bounded: the longest closure is a weekend of about two days. */
const MAX_STEPS = 8 * 24 * 4;

export interface MarketSession {
  open: boolean;
  /** When a closed market next opens, in milliseconds since 1970. */
  opensAt?: number;
  /** When a closed market closed, in milliseconds since 1970 (to the quarter hour). */
  closedAt?: number;
  /** Why it is closed, for people: "the weekend", "the daily break". */
  reason?: 'weekend' | 'daily break';
}

/** The day of the week (0 is Sunday) and the minutes since midnight, in New York, at a moment. */
function newYork(ms: number): { day: number; minutes: number } {
  const parts = NEW_YORK.formatToParts(ms);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return { day: DAYS[get('weekday')] ?? 0, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

const CLOSE = 17 * 60;
const GOLD_REOPEN = 18 * 60;

function isOpen(symbol: Pick<MarketSymbol, 'category'>, ms: number): boolean {
  if (symbol.category === 'crypto') return true;
  const { day, minutes } = newYork(ms);
  if (day === 6) return false; // Saturday
  if (day === 5) return minutes < CLOSE; // Friday: until the week's close
  if (day === 0) return minutes >= (symbol.category === 'metal' ? GOLD_REOPEN : CLOSE); // Sunday: from the week's open
  return symbol.category === 'metal' ? minutes < CLOSE || minutes >= GOLD_REOPEN : true; // Monday to Thursday: gold has its hour off
}

/** Whether the market is trading at a moment, and if not, since when and until when. */
export function marketSession(symbol: Pick<MarketSymbol, 'category'>, ms: number = Date.now()): MarketSession {
  if (isOpen(symbol, ms)) return { open: true };

  const start = Math.floor(ms / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
  let opensAt: number | undefined;
  for (let step = 1; step <= MAX_STEPS; step++) {
    const at = start + step * QUARTER_HOUR_MS;
    if (isOpen(symbol, at)) {
      opensAt = at;
      break;
    }
  }
  let closedAt: number | undefined;
  for (let step = 0; step <= MAX_STEPS; step++) {
    const at = start - step * QUARTER_HOUR_MS;
    if (isOpen(symbol, at)) {
      closedAt = at + QUARTER_HOUR_MS;
      break;
    }
  }
  const length = opensAt !== undefined && closedAt !== undefined ? opensAt - closedAt : 0;
  return { open: false, opensAt, closedAt, reason: length > 6 * 3_600_000 ? 'weekend' : 'daily break' };
}
