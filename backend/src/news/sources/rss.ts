import { XMLParser } from 'fast-xml-parser';
import { NewsSourceError } from '../news.types.js';
import { cleanText, safeUrl } from '../text.js';

export interface RssEntry {
  title: string;
  summary?: string;
  url: string;
  publishedAt: number;
}

// No entity expansion beyond the five standard ones, and no external resources are ever fetched by the parser.
const parser = new XMLParser({ ignoreAttributes: true, processEntities: false, parseTagValue: false, trimValues: true });

const asArray = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'object' && value !== null && '#text' in value ? String((value as { '#text': unknown })['#text']) : '');

/** The items of an RSS 2.0 feed (and the entries of an Atom one) with a title, an http(s) link and a date. Anything else is left out. */
export function parseRss(xml: string, base?: string): RssEntry[] {
  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(xml) as Record<string, unknown>;
  } catch {
    throw new NewsSourceError('The feed is not valid XML');
  }
  const rss = doc.rss as { channel?: { item?: unknown } } | undefined;
  const atom = doc.feed as { entry?: unknown } | undefined;
  if (!rss?.channel && !atom) throw new NewsSourceError('The feed is not RSS or Atom');

  const raw = rss?.channel ? asArray(rss.channel.item) : asArray(atom?.entry);
  const entries: RssEntry[] = [];
  for (const item of raw as Record<string, unknown>[]) {
    const title = cleanText(text(item.title), 200);
    const url = safeUrl(text(item.link) || text(item.guid), base);
    const when = Date.parse(text(item.pubDate) || text(item.published) || text(item.updated) || text(item['dc:date']));
    if (!title || !url || !Number.isFinite(when)) continue;
    const summary = cleanText(text(item.description) || text(item.summary), 280);
    entries.push({ title, ...(summary && { summary }), url, publishedAt: when });
  }
  return entries;
}
