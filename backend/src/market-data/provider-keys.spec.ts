import { describe, expect, it } from 'vitest';
import { twelveDataKeyReport, twelveDataKeys } from './provider-keys.js';

describe('twelveDataKeys', () => {
  it('lists the keys that are set, each with its own slot', () => {
    expect(twelveDataKeys({})).toEqual([]);
    expect(twelveDataKeys({ TWELVE_DATA_API_KEY: 'a' })).toEqual([{ slot: 1, key: 'a' }]);
    expect(twelveDataKeys({ TWELVE_DATA_API_KEY: 'a', TWELVE_DATA_API_KEY_3: 'c' })).toEqual([{ slot: 1, key: 'a' }, { slot: 3, key: 'c' }]);
  });
});

describe('twelveDataKeyReport', () => {
  const levels = (keys: Parameters<typeof twelveDataKeyReport>[0]) => twelveDataKeyReport(keys, 8, 780).map((line) => line.level);

  it('is green for all three keys', () => {
    const lines = twelveDataKeyReport([{ slot: 1, key: 'a' }, { slot: 2, key: 'b' }, { slot: 3, key: 'c' }], 8, 780);
    expect(lines.filter((l) => l.level === 'ok' && l.text.startsWith('🟢'))).toHaveLength(3);
    expect(lines.some((l) => l.level === 'warn')).toBe(false);
    expect(lines.at(-1)!.text).toBe('Twelve Data capacity: 3 keys, 24 calls a minute and 2,340 a day');
  });

  it('is green for the keys set and yellow for the one missing', () => {
    const lines = twelveDataKeyReport([{ slot: 1, key: 'a' }, { slot: 3, key: 'c' }], 8, 780);
    expect(lines.map((l) => l.text.slice(0, 2))).toEqual(['🟢', '🟡', '🟢', 'Tw']);
    expect(lines[1]!.text).toContain('key 2 of 3');
    expect(lines[1]!.text).toContain('TWELVE_DATA_API_KEY_2');
  });

  it('warns about the two missing slots when only one key is set', () => {
    expect(levels([{ slot: 1, key: 'a' }])).toEqual(['ok', 'warn', 'warn', 'ok']);
  });

  it('is red, and says what to set, when there is no key', () => {
    const lines = twelveDataKeyReport([], 8, 780);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.level).toBe('error');
    expect(lines[0]!.text).toContain('TWELVE_DATA_API_KEY');
  });

  it('never prints a key', () => {
    const text = twelveDataKeyReport([{ slot: 1, key: 'SECRET-VALUE' }], 8, 780).map((l) => l.text).join('\n');
    expect(text).not.toContain('SECRET-VALUE');
  });
});
