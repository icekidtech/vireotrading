import { findSymbol } from '../market-data/symbols.js';

/** The words that tell a story is about a currency or an asset. Matched as whole words, ignoring case. */
const WORDS: Record<string, RegExp> = {
  USD: /\b(usd|us dollar|u\.s\. dollar|greenback|fed|fomc|federal reserve|powell)\b|(?<!australian |canadian |new zealand |hong kong |singapore )\bdollar\b/i,
  EUR: /\b(eur|euro|eurozone|euro zone|euro area|ecb|european central bank|lagarde)\b/i,
  GBP: /\b(gbp|sterling|pound|boe|bank of england)\b/i,
  JPY: /\b(jpy|yen|boj|bank of japan)\b/i,
  CHF: /\b(chf|swiss franc|snb|swiss national bank)\b/i,
  AUD: /\b(aud|australian dollar|aussie|rba|reserve bank of australia)\b/i,
  CAD: /\b(cad|canadian dollar|loonie|bank of canada)\b/i,
  NZD: /\b(nzd|new zealand dollar|rbnz)\b/i,
  XAU: /\b(xau|gold|bullion)\b/i,
  BTC: /\b(btc|bitcoin)\b/i,
  ETH: /\b(eth|ethereum|ether)\b/i,
  SOL: /\b(sol|solana)\b/i,
  XRP: /\b(xrp|ripple)\b/i,
  DOGE: /\b(doge|dogecoin)\b/i,
};

/** Currencies and assets a headline and its summary are about. */
export function tagCurrencies(...texts: (string | undefined)[]): string[] {
  const text = texts.filter(Boolean).join(' ');
  return Object.entries(WORDS).flatMap(([code, pattern]) => (pattern.test(text) ? [code] : []));
}

/** What a market is made of: EURUSD is EUR and USD, XAUUSD is XAU and USD. A crypto pair is just the coin, so "US dollar" news is not all crypto news. */
export function currenciesOfMarket(symbolId: string): string[] {
  const symbol = findSymbol(symbolId.toUpperCase());
  if (!symbol) return [];
  const [base, quote] = symbol.providerSymbol.split('/') as [string, string];
  return symbol.category === 'crypto' ? [base] : [base, quote];
}
