import { describe, expect, it } from 'vitest';
import { findSymbol } from '../market-data/symbols.js';
import { cleanBookmarks } from './bookmarks.js';
import { PLAYBOOKS } from './playbooks.content.js';
import { DISCLAIMER, playbookSchema } from './playbooks.schemas.js';
import { PlaybooksService } from './playbooks.service.js';

const everyText = (playbook: (typeof PLAYBOOKS)[number]): string[] => Object.values(playbook).flatMap((value) => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []));

describe('the playbooks', () => {
  it('each follow the format, and there is at least the first five', () => {
    expect(PLAYBOOKS.length).toBeGreaterThanOrEqual(5);
    for (const playbook of PLAYBOOKS) {
      const parsed = playbookSchema.safeParse(playbook);
      expect(parsed.success, `${playbook.id}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`).toBe(true);
    }
  });

  it('have their own address, and practise on a market we offer', () => {
    expect(new Set(PLAYBOOKS.map((p) => p.id)).size).toBe(PLAYBOOKS.length);
    for (const playbook of PLAYBOOKS) {
      expect(findSymbol(playbook.practiseOn), playbook.id).toBeDefined();
      const symbol = findSymbol(playbook.practiseOn)!;
      expect(playbook.markets, `${playbook.id} practises on ${symbol.id}`).toContain(symbol.category);
    }
  });

  it('say nothing about how well they have done, or promise anything', () => {
    // A claim about results would have to be backed by results. These are rules and cautions only.
    const claims = /(?<!not )(?<!no )guarante|risk[- ]free|never lose|always work|win rate|success rate|profit(s)? every|\d+\s?% (of the time|win)|backtest(ed)? (show|result)|proven|get rich/i;
    for (const playbook of PLAYBOOKS) for (const text of everyText(playbook)) expect(text, playbook.id).not.toMatch(claims);
  });

  it('each say where they go wrong, and say it is the house, not a named trader, who wrote them', () => {
    for (const playbook of PLAYBOOKS) {
      expect(playbook.risks.length, playbook.id).toBeGreaterThanOrEqual(2);
      expect(playbook.author, playbook.id).toEqual({ name: 'Vireo Learning', kind: 'house' });
    }
  });

  it('come with a plain disclaimer', () => {
    expect(DISCLAIMER).toMatch(/not investment advice/i);
  });
});

describe('PlaybooksService', () => {
  const service = new PlaybooksService();

  it('lists a summary of each, without the full steps', () => {
    const list = service.list({});
    expect(list).toHaveLength(PLAYBOOKS.length);
    expect(Object.keys(list[0]!).sort()).toEqual(['author', 'direction', 'id', 'level', 'markets', 'style', 'summary', 'timeframes', 'title']);
  });

  it('filters by level, style, market, timeframe and search', () => {
    expect(service.list({ level: 'beginner' }).every((p) => p.level === 'beginner')).toBe(true);
    expect(service.list({ level: 'advanced' }).map((p) => p.id)).toEqual(['fair-value-gap-retracement']);
    expect(service.list({ style: 'pullback' }).map((p) => p.id).sort()).toEqual(['fibonacci-retracement-pullback', 'trend-pullback-ema']);
    expect(service.list({ timeframe: '1d' }).every((p) => p.timeframes.includes('1d'))).toBe(true);
    expect(service.list({ q: 'FIBONACCI' }).map((p) => p.id)).toContain('fibonacci-retracement-pullback');
    expect(service.list({ q: 'moving average' }).map((p) => p.id)).toContain('trend-pullback-ema');
    expect(service.list({ q: 'zzzz' })).toEqual([]);
  });

  it('gives the whole playbook by id, and refuses an unknown one', () => {
    expect(service.get('breakout-retest').entry.length).toBeGreaterThan(0);
    expect(() => service.get('nope-nope')).toThrow('Unknown playbook');
  });
});

describe('cleanBookmarks', () => {
  it('keeps what exists, once, and drops the rest', () => {
    expect(cleanBookmarks(['breakout-retest', 'breakout-retest', 'gone-playbook', 'trend-pullback-ema'])).toEqual(['breakout-retest', 'trend-pullback-ema']);
    expect(cleanBookmarks(null)).toEqual([]);
    expect(cleanBookmarks('nonsense')).toEqual([]);
    expect(cleanBookmarks(Array.from({ length: 60 }, () => 'breakout-retest'))).toEqual([]); // too many to be valid
  });
});
