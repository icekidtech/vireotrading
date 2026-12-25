import { describe, expect, it, vi } from 'vitest';
import { NewsSourceError } from '../news.types.js';
import { centralBankFeed } from './central-bank.js';
import { currentsFeed } from './currents.js';
import { parseRss } from './rss.js';

const reply = (body: string, status = 200) => new Response(body, { status });
const json = (body: unknown, status = 200) => reply(JSON.stringify(body), status);

// The shape of the ECB's public feed (https://www.ecb.europa.eu/rss/press.html), cut down.
const ECB = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>ECB</title>
<item><title> Isabel Schnabel: Interview with Frankfurter Allgemeine Zeitung</title><link>https://www.ecb.europa.eu//press/inter/date/2026/html/ecb.in261224~e2c981aef6.en.html</link><guid>https://www.ecb.europa.eu//press/inter/date/2026/html/ecb.in261224~e2c981aef6.en.html</guid><pubDate>Wed, 24 Dec 2026 07:45:00 +0100</pubDate><description>The euro &amp; inflation</description></item>
<item><title>Bad link</title><link>javascript:alert(1)</link><pubDate>Wed, 24 Dec 2026 07:45:00 +0100</pubDate></item>
<item><title>No date</title><link>https://example.com/x</link></item>
</channel></rss>`;

describe('parseRss', () => {
  it('reads items with a title, a web link and a date, and drops the rest', () => {
    const entries = parseRss(ECB);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      title: 'Isabel Schnabel: Interview with Frankfurter Allgemeine Zeitung',
      summary: 'The euro & inflation',
      url: 'https://www.ecb.europa.eu//press/inter/date/2026/html/ecb.in261224~e2c981aef6.en.html',
      publishedAt: Date.parse('2026-12-24T06:45:00Z'),
    });
  });

  it('reads one item as well as many, and Atom entries', () => {
    const one = '<rss><channel><item><title>A</title><link>https://a.com/1</link><pubDate>Thu, 24 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
    expect(parseRss(one)).toHaveLength(1);
    const atom = '<feed><entry><title>B</title><link>https://b.com/1</link><updated>2026-12-24T10:00:00Z</updated></entry></feed>';
    expect(parseRss(atom)).toHaveLength(1);
  });

  it('refuses what is not a feed, and does not expand entities', () => {
    expect(() => parseRss('<html><body>Access Denied</body></html>')).toThrow(NewsSourceError);
    expect(() => parseRss('not xml at all <<<')).not.toThrow(RangeError);
    const bomb = '<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]><rss><channel><item><title>&b;</title><link>https://a.com/</link><pubDate>Thu, 24 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
    expect(parseRss(bomb)[0]?.title.length ?? 0).toBeLessThan(50);
  });
});

describe('centralBankFeed', () => {
  it('makes headlines of a bank\'s own feed, credited to the bank and about its currency', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => reply(ECB));
    const items = await centralBankFeed('ecb', fetchImpl).fetch();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ source: 'ecb', publisher: 'European Central Bank', currencies: ['EUR'] });
    expect(items[0]!.id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('reads both of the Fed\'s feeds', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => reply(ECB));
    await centralBankFeed('fed', fetchImpl).fetch();
    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual(['https://www.federalreserve.gov/feeds/press_monetary.xml', 'https://www.federalreserve.gov/feeds/speeches.xml']);
  });

  it('fails with a plain message when the bank does not answer', async () => {
    await expect(centralBankFeed('ecb', vi.fn().mockResolvedValue(reply('', 503))).fetch()).rejects.toThrow('European Central Bank answered 503');
    await expect(centralBankFeed('ecb', vi.fn().mockRejectedValue(new Error('down'))).fetch()).rejects.toThrow('did not answer (Error)');
    const reset = Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNRESET' } });
    await expect(centralBankFeed('ecb', vi.fn().mockRejectedValue(reset)).fetch()).rejects.toThrow('did not answer (ECONNRESET)');
  });
});

describe('currentsFeed', () => {
  const story = { id: '1', title: 'U.S. Dollar Slides As Decline In Crude Oil', description: 'The dollar fell <b>sharply</b>', url: 'https://forex.example.com/a', domain: 'forex.example.com', source: { id: 'x', name: 'Finance' }, published: '2026-12-24 23:57:12 +0000' };

  it('sends the key as a header, never in the address, and turns stories into headlines', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ status: 'ok', news: [story, { ...story, id: '2', url: 'javascript:x' }, { ...story, id: '3', published: 'yesterday' }, { ...story, id: '4', url: 'https://x.com/p', title: 'Pharma firm opens new plant', description: 'Production grows' }, { ...story, id: '5', url: 'https://x.com/q', source: 'plain text source' }] }));
    const items = await currentsFeed('SECRET', fetchImpl).fetch();
    expect(items).toHaveLength(2); // the pharma story names no currency and is left out
    expect(items[0]).toMatchObject({ source: 'currents', publisher: 'forex.example.com', summary: 'The dollar fell sharply', currencies: ['USD'], publishedAt: Date.parse('2026-12-24T23:57:12Z') });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).not.toContain('SECRET');
    expect(new URL(String(url)).searchParams.get('domain_not')).toBe('tipranks.com');
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer SECRET' });
  });

  it('refuses an unexpected reply, without saying anything secret', async () => {
    const error = await currentsFeed('SECRET', vi.fn().mockResolvedValue(json({ status: 'error', msg: 'bad' }))).fetch().catch((e) => e);
    expect(error).toBeInstanceOf(NewsSourceError);
    expect(error.message).not.toContain('SECRET');
    await expect(currentsFeed('K', vi.fn().mockResolvedValue(json({ hello: 1 }))).fetch()).rejects.toThrow(NewsSourceError);
    await expect(currentsFeed('K', vi.fn().mockResolvedValue(reply('<html>', 200))).fetch()).rejects.toThrow('not JSON');
  });
});
