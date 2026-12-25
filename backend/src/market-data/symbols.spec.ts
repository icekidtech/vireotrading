import { describe, expect, it } from 'vitest';
import { SYMBOLS, findSymbol } from './symbols.js';

describe('SYMBOLS', () => {
  it('has each market once, by id and by what the provider calls it', () => {
    expect(new Set(SYMBOLS.map((s) => s.id)).size).toBe(SYMBOLS.length);
    expect(new Set(SYMBOLS.map((s) => `${s.provider}:${s.providerSymbol}`)).size).toBe(SYMBOLS.length);
  });

  it('names every market the testers asked for', () => {
    for (const id of ['GBPJPY', 'XAUUSD', 'BTCUSD', 'EURUSD', 'GBPUSD', 'CHFJPY', 'AUDUSD', 'CADJPY']) expect(findSymbol(id), id).toBeDefined();
  });

  it('gives every id the shape the app accepts, and its provider the name with a slash', () => {
    for (const symbol of SYMBOLS) {
      expect(symbol.id).toMatch(/^[A-Z0-9]{3,20}$/);
      expect(symbol.providerSymbol).toMatch(/^[A-Z]{3,10}\/[A-Z]{3}$/);
    }
  });

  it('has the right number of decimals: five for the dollar pairs, three for the yen pairs, two for gold and bitcoin', () => {
    expect(findSymbol('EURUSD')!.decimals).toBe(5);
    expect(findSymbol('AUDUSD')!.decimals).toBe(5);
    for (const id of ['GBPJPY', 'CHFJPY', 'CADJPY']) expect(findSymbol(id)!.decimals).toBe(3);
    for (const id of ['XAUUSD', 'BTCUSD']) expect(findSymbol(id)!.decimals).toBe(2);
    for (const symbol of SYMBOLS) expect(Number.isInteger(symbol.decimals) && symbol.decimals >= 0 && symbol.decimals <= 8).toBe(true);
  });

  it('has every crypto pair on Alpaca, with enough decimals for what it costs', () => {
    const crypto = SYMBOLS.filter((s) => s.category === 'crypto');
    expect(crypto.length).toBeGreaterThanOrEqual(30);
    for (const symbol of crypto) expect(symbol.provider).toBe('alpaca');
    expect(findSymbol('ETHUSD')!.decimals).toBe(2);
    expect(findSymbol('SHIBUSD')!.decimals).toBe(8);
  });

  it('keeps forex on Twelve Data, which is the provider that covers it', () => {
    for (const symbol of SYMBOLS.filter((s) => s.category === 'forex')) expect(symbol.provider).toBe('twelvedata');
  });
});
