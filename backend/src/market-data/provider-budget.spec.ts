import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryCacheStore } from '../../test/support/in-memory-cache.js';
import { ProviderBudget } from './provider-budget.js';

const SEVEN = ['XAUUSD', 'GBPJPY', 'EURUSD', 'GBPUSD', 'CHFJPY', 'AUDUSD', 'CADJPY'];
const setup = (limit = 7, markets = SEVEN) => {
  const cache = new InMemoryCacheStore();
  const budget = new ProviderBudget(cache, { twelvedata: limit, alpaca: 150 }, (provider) => (provider === 'twelvedata' ? markets : ['BTCUSD']));
  return { cache, budget };
};
const useAll = async (budget: ProviderBudget, markets: string[]) => {
  for (const market of markets) await budget.noteInUse('twelvedata', market);
};

describe('ProviderBudget', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T12:00:30Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('gives each of seven markets in use its own call, so one cannot use up the others', async () => {
    const { budget } = setup();
    await useAll(budget, SEVEN);
    // The first market asks for everything it can: it gets its share, and what the others will not need is held back.
    expect(await budget.take('twelvedata', 'EURUSD', 1)).toBe(true);
    expect(await budget.take('twelvedata', 'EURUSD', 1)).toBe(false);
    expect(await budget.take('twelvedata', 'EURUSD', 1)).toBe(false);
    for (const market of SEVEN.filter((m) => m !== 'EURUSD')) expect(await budget.take('twelvedata', market, 1), market).toBe(true);
    // The minute is now used: no more for anyone.
    for (const market of SEVEN) expect(await budget.take('twelvedata', market, 1)).toBe(false);
  });

  it('lets a market use more than its share when the others are not in use', async () => {
    const { budget } = setup();
    await useAll(budget, ['EURUSD', 'GBPUSD']); // two in use: three calls each, one left over
    let taken = 0;
    for (let i = 0; i < 10; i++) if (await budget.take('twelvedata', 'EURUSD', 1)) taken++;
    expect(taken).toBe(4); // its share of three, and the one nobody else's share needs (3 of the other's 3 are held back)
    expect(await budget.take('twelvedata', 'GBPUSD', 1)).toBe(true); // still has its own
    expect(await budget.take('twelvedata', 'GBPUSD', 1)).toBe(true);
    expect(await budget.take('twelvedata', 'GBPUSD', 1)).toBe(true);
    expect(await budget.take('twelvedata', 'GBPUSD', 1)).toBe(false);
  });

  it('gives a lone market the whole budget', async () => {
    const { budget } = setup();
    await useAll(budget, ['XAUUSD']);
    for (let i = 0; i < 7; i++) expect(await budget.take('twelvedata', 'XAUUSD', 1)).toBe(true);
    expect(await budget.take('twelvedata', 'XAUUSD', 1)).toBe(false);
  });

  it('counts a market as in use even if it was never noted, when it is the one asking', async () => {
    const { budget } = setup();
    expect(await budget.take('twelvedata', 'CADJPY', 1)).toBe(true);
  });

  it('stops counting a market once nobody has asked for it for a couple of minutes', async () => {
    const { budget } = setup();
    await useAll(budget, SEVEN);
    vi.advanceTimersByTime(3 * 60_000); // all of them go quiet; the minute has changed too
    await useAll(budget, ['EURUSD']);
    let taken = 0;
    for (let i = 0; i < 10; i++) if (await budget.take('twelvedata', 'EURUSD', 1)) taken++;
    expect(taken).toBe(7);
  });

  it('starts the budget again each minute', async () => {
    const { budget } = setup();
    await useAll(budget, ['XAUUSD']);
    for (let i = 0; i < 7; i++) await budget.take('twelvedata', 'XAUUSD', 1);
    expect(await budget.take('twelvedata', 'XAUUSD', 1)).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(await budget.take('twelvedata', 'XAUUSD', 1)).toBe(true);
  });

  it('charges a load that needs several provider calls, and never more than the whole minute', async () => {
    const { budget } = setup();
    await useAll(budget, ['XAUUSD']);
    expect(await budget.take('twelvedata', 'XAUUSD', 5)).toBe(true);
    expect(await budget.take('twelvedata', 'XAUUSD', 3)).toBe(false); // 5 + 3 > 7: taken nothing
    expect(await budget.take('twelvedata', 'XAUUSD', 2)).toBe(true);
    const { budget: another } = setup();
    expect(await another.take('twelvedata', 'XAUUSD', 50)).toBe(true); // a cost beyond the limit is capped at the limit, not refused for ever
  });

  it('keeps providers apart: Alpaca has its own budget and its own market', async () => {
    const { budget } = setup();
    await useAll(budget, SEVEN);
    for (let i = 0; i < 150; i++) expect(await budget.take('alpaca', 'BTCUSD', 1)).toBe(true);
    expect(await budget.take('alpaca', 'BTCUSD', 1)).toBe(false);
    expect(await budget.take('twelvedata', 'EURUSD', 1)).toBe(true);
  });

  it('never goes over the limit when requests arrive together', async () => {
    const { budget } = setup();
    await useAll(budget, ['XAUUSD', 'EURUSD']);
    const answers = await Promise.all(Array.from({ length: 30 }, (_, i) => budget.take('twelvedata', i % 2 ? 'XAUUSD' : 'EURUSD', 1)));
    expect(answers.filter(Boolean).length).toBeLessThanOrEqual(7);
    expect(answers.filter(Boolean).length).toBeGreaterThanOrEqual(6);
  });

  it('stops for the day at the daily cap, and starts again at UTC midnight', async () => {
    const cache = new InMemoryCacheStore();
    const budget = new ProviderBudget(cache, { twelvedata: 8, alpaca: 150 }, () => ['EURUSD'], { twelvedata: 10 });
    let taken = 0;
    for (let minute = 0; minute < 3; minute++) {
      vi.setSystemTime(new Date(Date.UTC(2026, 11, 25, 12, minute, 30)));
      for (let i = 0; i < 8; i++) if (await budget.take('twelvedata', 'EURUSD', 1)) taken++;
    }
    expect(taken).toBe(10); // 8 in the first minute, 2 in the second, none after
    vi.setSystemTime(new Date('2026-12-26T00:00:30Z'));
    expect(await budget.take('twelvedata', 'EURUSD', 1)).toBe(true);
    // A provider with no daily cap is not held to one.
    for (let i = 0; i < 100; i++) expect(await budget.take('alpaca', 'BTCUSD', 1)).toBe(true);
  });

  it('spreads calls over the keys, each with its own minute and day limits', async () => {
    const cache = new InMemoryCacheStore();
    const budget = new ProviderBudget(cache, { twelvedata: 2, alpaca: 150 }, () => ['EURUSD'], { twelvedata: 3 }, (p) => (p === 'twelvedata' ? [1, 3] : [1]));
    const used: Array<number | null> = [];
    for (let i = 0; i < 5; i++) used.push(await budget.takeSlot('twelvedata', 'EURUSD', 1));
    // Two keys, two calls a minute each: four calls, then nothing until the minute turns.
    expect(used.slice(0, 4).sort((a, b) => a! - b!)).toEqual([1, 1, 3, 3]);
    expect(used[4]).toBeNull();
    // Next minute: each key has one call left for the day (3 a day), then both are done for the day.
    vi.setSystemTime(new Date('2026-12-25T12:01:30Z'));
    expect([await budget.takeSlot('twelvedata', 'EURUSD', 1), await budget.takeSlot('twelvedata', 'EURUSD', 1)].sort((a, b) => a! - b!)).toEqual([1, 3]);
    expect(await budget.takeSlot('twelvedata', 'EURUSD', 1)).toBeNull();
    vi.setSystemTime(new Date('2026-12-26T00:00:30Z'));
    expect(await budget.takeSlot('twelvedata', 'EURUSD', 1)).not.toBeNull();
  });

  it('sets a key aside when told it is out of calls, until its limit resets', async () => {
    const cache = new InMemoryCacheStore();
    const budget = new ProviderBudget(cache, { twelvedata: 8, alpaca: 150 }, () => ['EURUSD'], {}, () => [1, 2]);
    await budget.markSlotOff('twelvedata', 1, 'minute');
    for (let i = 0; i < 4; i++) expect(await budget.takeSlot('twelvedata', 'EURUSD', 1)).toBe(2);
    vi.setSystemTime(new Date('2026-12-25T12:02:05Z'));
    const slots = new Set<number | null>();
    for (let i = 0; i < 4; i++) slots.add(await budget.takeSlot('twelvedata', 'EURUSD', 1));
    expect(slots.has(1)).toBe(true);
    await budget.markSlotOff('twelvedata', 1, 'day');
    await budget.markSlotOff('twelvedata', 2, 'day');
    expect(await budget.takeSlot('twelvedata', 'EURUSD', 1)).toBeNull();
  });

  it('shares each market\'s calls over all the keys: more keys, bigger shares', async () => {
    const cache = new InMemoryCacheStore();
    const budget = new ProviderBudget(cache, { twelvedata: 8, alpaca: 150 }, () => SEVEN, {}, () => [1, 2, 3]);
    await useAll(budget, SEVEN);
    let taken = 0;
    for (let i = 0; i < 10; i++) if (await budget.take('twelvedata', 'EURUSD', 1)) taken++;
    expect(taken).toBe(3 + 3); // its share (24 / 7 = 3) and what the others' shares leave over (24 - 21 = 3)
  });
});
