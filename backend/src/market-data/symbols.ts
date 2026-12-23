import type { ProviderId } from './market-data.types.js';

export interface MarketSymbol {
  /** What the app and API call it. */
  id: string;
  name: string;
  /** The kind of market, for grouping in the symbol list. */
  category: 'crypto' | 'metal';
  provider: ProviderId;
  /** What the provider calls it. */
  providerSymbol: string;
}

/** The markets available at launch. Adding one is adding a line here, as long as a provider covers it. */
export const SYMBOLS: readonly MarketSymbol[] = [
  { id: 'XAUUSD', name: 'Gold / US Dollar', category: 'metal', provider: 'twelvedata', providerSymbol: 'XAU/USD' },
  { id: 'BTCUSD', name: 'Bitcoin / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'BTC/USD' },
];

export function findSymbol(id: string): MarketSymbol | undefined {
  return SYMBOLS.find((symbol) => symbol.id === id);
}
