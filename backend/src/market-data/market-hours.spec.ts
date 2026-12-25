import { describe, expect, it } from 'vitest';
import { marketSession } from './market-hours.js';

const forex = { category: 'forex' } as const;
const gold = { category: 'metal' } as const;
const crypto = { category: 'crypto' } as const;
const at = (iso: string) => Date.parse(iso);

describe('marketSession', () => {
  it('has crypto trading at every moment, weekends and holidays included', () => {
    for (const iso of ['2026-12-26T12:00:00Z', '2026-12-25T00:00:00Z', '2026-07-04T03:00:00Z']) expect(marketSession(crypto, at(iso)).open).toBe(true);
  });

  it('has currency pairs open through the week and closed from Friday 17:00 New York to Sunday 17:00 (winter: 22:00 UTC)', () => {
    expect(marketSession(forex, at('2026-12-23T03:00:00Z')).open).toBe(true); // Wednesday, small hours
    expect(marketSession(forex, at('2026-12-25T21:59:00Z')).open).toBe(true); // Friday, a minute before the close
    const closed = marketSession(forex, at('2026-12-25T22:01:00Z'));
    expect(closed.open).toBe(false);
    expect(closed.reason).toBe('weekend');
    expect(closed.closedAt).toBe(at('2026-12-25T22:00:00Z'));
    expect(closed.opensAt).toBe(at('2026-12-27T22:00:00Z')); // Sunday 17:00 New York
    expect(marketSession(forex, at('2026-12-26T12:00:00Z')).open).toBe(false); // Saturday
    expect(marketSession(forex, at('2026-12-27T21:59:00Z')).open).toBe(false);
    expect(marketSession(forex, at('2026-12-27T22:00:00Z')).open).toBe(true);
  });

  it('follows New York\'s clocks: in summer the week closes and opens an hour earlier in UTC', () => {
    expect(marketSession(forex, at('2026-07-10T20:59:00Z')).open).toBe(true); // Friday 16:59 New York
    expect(marketSession(forex, at('2026-07-10T21:01:00Z')).open).toBe(false);
    expect(marketSession(forex, at('2026-07-12T21:00:00Z')).open).toBe(true); // Sunday 17:00 New York
  });

  it('gives gold the same week, and an hour off every day from 17:00 to 18:00 New York', () => {
    expect(marketSession(gold, at('2026-12-23T21:30:00Z')).open).toBe(true); // Wednesday 16:30
    const breakTime = marketSession(gold, at('2026-12-23T22:30:00Z')); // Wednesday 17:30
    expect(breakTime.open).toBe(false);
    expect(breakTime.reason).toBe('daily break');
    expect(breakTime.opensAt).toBe(at('2026-12-23T23:00:00Z'));
    expect(marketSession(gold, at('2026-12-23T23:00:00Z')).open).toBe(true);
    expect(marketSession(gold, at('2026-12-27T22:30:00Z')).open).toBe(false); // Sunday 17:30: gold opens an hour after the currencies
    expect(marketSession(gold, at('2026-12-27T23:00:00Z')).open).toBe(true);
    expect(marketSession(forex, at('2026-12-23T22:30:00Z')).open).toBe(true); // the currencies have no daily break
  });

  it('says nothing more than "open" when it is open', () => {
    expect(marketSession(forex, at('2026-12-23T12:00:00Z'))).toEqual({ open: true });
  });
});
