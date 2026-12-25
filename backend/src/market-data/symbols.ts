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
  // Crypto: every USD pair Alpaca lists (stablecoins left out, as their price never moves).
  { id: 'AAVEUSD', name: 'Aave / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'AAVE/USD', decimals: 3 },
  { id: 'ADAUSD', name: 'Cardano / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'ADA/USD', decimals: 5 },
  { id: 'ARBUSD', name: 'Arbitrum / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'ARB/USD', decimals: 5 },
  { id: 'AVAXUSD', name: 'Avalanche / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'AVAX/USD', decimals: 4 },
  { id: 'BATUSD', name: 'Basic Attention Token / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'BAT/USD', decimals: 6 },
  { id: 'BCHUSD', name: 'Bitcoin Cash / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'BCH/USD', decimals: 2 },
  { id: 'BONKUSD', name: 'Bonk / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'BONK/USD', decimals: 8 },
  { id: 'CRVUSD', name: 'Curve DAO / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'CRV/USD', decimals: 5 },
  { id: 'DOGEUSD', name: 'Dogecoin / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'DOGE/USD', decimals: 6 },
  { id: 'DOTUSD', name: 'Polkadot / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'DOT/USD', decimals: 4 },
  { id: 'ETHUSD', name: 'Ethereum / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'ETH/USD', decimals: 2 },
  { id: 'FILUSD', name: 'Filecoin / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'FIL/USD', decimals: 4 },
  { id: 'GRTUSD', name: 'The Graph / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'GRT/USD', decimals: 5 },
  { id: 'HYPEUSD', name: 'Hyperliquid / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'HYPE/USD', decimals: 3 },
  { id: 'LDOUSD', name: 'Lido DAO / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'LDO/USD', decimals: 5 },
  { id: 'LINKUSD', name: 'Chainlink / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'LINK/USD', decimals: 4 },
  { id: 'LTCUSD', name: 'Litecoin / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'LTC/USD', decimals: 2 },
  { id: 'ONDOUSD', name: 'Ondo / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'ONDO/USD', decimals: 5 },
  { id: 'PAXGUSD', name: 'PAX Gold / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'PAXG/USD', decimals: 2 },
  { id: 'PEPEUSD', name: 'Pepe / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'PEPE/USD', decimals: 8 },
  { id: 'POLUSD', name: 'Polygon / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'POL/USD', decimals: 5 },
  { id: 'RENDERUSD', name: 'Render / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'RENDER/USD', decimals: 4 },
  { id: 'SHIBUSD', name: 'Shiba Inu / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'SHIB/USD', decimals: 8 },
  { id: 'SKYUSD', name: 'Sky / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'SKY/USD', decimals: 5 },
  { id: 'SOLUSD', name: 'Solana / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'SOL/USD', decimals: 3 },
  { id: 'SUSHIUSD', name: 'SushiSwap / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'SUSHI/USD', decimals: 5 },
  { id: 'TRUMPUSD', name: 'Official Trump / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'TRUMP/USD', decimals: 4 },
  { id: 'UNIUSD', name: 'Uniswap / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'UNI/USD', decimals: 4 },
  { id: 'WIFUSD', name: 'dogwifhat / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'WIF/USD', decimals: 5 },
  { id: 'XRPUSD', name: 'XRP / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'XRP/USD', decimals: 5 },
  { id: 'XTZUSD', name: 'Tezos / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'XTZ/USD', decimals: 5 },
  { id: 'YFIUSD', name: 'yearn.finance / US Dollar', category: 'crypto', provider: 'alpaca', providerSymbol: 'YFI/USD', decimals: 2 },
];

export function findSymbol(id: string): MarketSymbol | undefined {
  return SYMBOLS.find((symbol) => symbol.id === id);
}
