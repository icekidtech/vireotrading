import { describe, expect, it } from 'vitest';
import { currenciesOfMarket, tagCurrencies } from './currencies.js';
import { cleanText, itemId, safeUrl } from './text.js';

describe('cleanText', () => {
  it('removes tags, decodes entities and keeps it short', () => {
    expect(cleanText('<p>Fed &amp; ECB&nbsp;hold <b>rates</b></p>', 100)).toBe('Fed & ECB hold rates');
    expect(cleanText('<![CDATA[Rates &#8211; unchanged]]>', 100)).toBe('Rates – unchanged');
    expect(cleanText('a'.repeat(50), 10)).toBe('aaaaaaaaa…');
    expect(cleanText(undefined, 10)).toBe('');
    expect(cleanText('x\u0000y\u0007z', 10)).toBe('x y z');
  });

  it('never turns text into a tag again, and ignores a nonsense entity', () => {
    expect(cleanText('&lt;script&gt;alert(1)&lt;/script&gt;', 100)).toBe('<script>alert(1)</script>'); // shown as text by the page, never run
    expect(cleanText('&#99999999999;', 10)).toBe('');
  });
});

describe('safeUrl', () => {
  it('lets only http and https through', () => {
    expect(safeUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeUrl('/news/x/', 'https://www.tradingview.com')).toBe('https://www.tradingview.com/news/x/');
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'ftp://x.com', '', 'not a url', 5, null]) expect(safeUrl(bad)).toBeNull();
    expect(safeUrl(`https://a.com/${'x'.repeat(3000)}`)).toBeNull();
  });
});

describe('itemId', () => {
  it('is the same for the same story, and differs by source', () => {
    expect(itemId('ecb', 'https://a/b')).toBe(itemId('ecb', 'https://a/b'));
    expect(itemId('ecb', 'https://a/b')).not.toBe(itemId('fed', 'https://a/b'));
    expect(itemId('ecb', 'https://a/b')).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('tagCurrencies', () => {
  it('finds the currencies a headline is about', () => {
    expect(tagCurrencies('ECB holds rates as the euro slips against the dollar')).toEqual(['USD', 'EUR']);
    expect(tagCurrencies('Yen jumps after Bank of Japan hint', 'Sterling steady')).toEqual(['GBP', 'JPY']);
    expect(tagCurrencies('Gold climbs while Bitcoin slides')).toEqual(['XAU', 'BTC']);
  });

  it('does not call every dollar the US dollar, or every word a currency', () => {
    expect(tagCurrencies('The Australian dollar rallies')).toEqual(['AUD']);
    expect(tagCurrencies('Canadian dollar and the loonie')).toEqual(['CAD']);
    expect(tagCurrencies('A federal court hears the case; confederate flags')).toEqual([]);
    expect(tagCurrencies('Wind turbine components may get duty relief')).toEqual([]);
  });
});

describe('currenciesOfMarket', () => {
  it('gives the two sides of a pair, and only the coin for crypto', () => {
    expect(currenciesOfMarket('EURUSD')).toEqual(['EUR', 'USD']);
    expect(currenciesOfMarket('xauusd')).toEqual(['XAU', 'USD']);
    expect(currenciesOfMarket('BTCUSD')).toEqual(['BTC']);
    expect(currenciesOfMarket('NOPE')).toEqual([]);
  });
});
