import type { ProviderId } from './market-data.types.js';

export interface MarketSymbol {
  /** What the app and API call it. */
  id: string;
  name: string;
  /** The kind of market, for grouping in the symbol list. */
  category: 'crypto' | 'metal' | 'forex';
  provider: ProviderId;
  /** What the provider calls it. */
  providerSymbol: string;
  /** How many decimals its prices have: the smallest step is one in the last of them (EUR/USD moves by 0.00001, gold by 0.01). */
  decimals: number;
}

/** The markets available. Adding one is adding a line here, as long as a provider covers it. */
export const SYMBOLS: readonly MarketSymbol[] = [
  { id: 'XAUUSD', name: 'Gold / US Dollar', category: 'metal', provider: 'twelvedata', providerSymbol: 'XAU/USD', decimals: 2 },
  { id: 'BTCUSD', name: 'Bitcoin / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'BTC/USD', decimals: 2 },
  { id: 'GBPJPY', name: 'British Pound / Japanese Yen', category: 'forex', provider: 'twelvedata', providerSymbol: 'GBP/JPY', decimals: 3 },
  { id: 'EURUSD', name: 'Euro / US Dollar', category: 'forex', provider: 'twelvedata', providerSymbol: 'EUR/USD', decimals: 5 },
  { id: 'GBPUSD', name: 'British Pound / US Dollar', category: 'forex', provider: 'twelvedata', providerSymbol: 'GBP/USD', decimals: 5 },
  { id: 'CHFJPY', name: 'Swiss Franc / Japanese Yen', category: 'forex', provider: 'twelvedata', providerSymbol: 'CHF/JPY', decimals: 3 },
  { id: 'AUDUSD', name: 'Australian Dollar / US Dollar', category: 'forex', provider: 'twelvedata', providerSymbol: 'AUD/USD', decimals: 5 },
  { id: 'CADJPY', name: 'Canadian Dollar / Japanese Yen', category: 'forex', provider: 'twelvedata', providerSymbol: 'CAD/JPY', decimals: 3 },
];

export function findSymbol(id: string): MarketSymbol | undefined {
  return SYMBOLS.find((symbol) => symbol.id === id);
}
