import { NewsSourceError } from './news.types.js';

const TIMEOUT_MS = 15_000;
/** No feed we read is anywhere near this big: a bigger answer is wrong. */
const MAX_BYTES = 3_000_000;
/** Some sites refuse the default client name; this one says who is asking, with no personal details. */
const USER_AGENT = 'VireoTrading/1.0 (news reader)';

/** Why a request failed, in a word: a network code (ENOTFOUND, ECONNRESET, ETIMEDOUT) or the kind of error. Never the address or a header. */
export function reasonOf(error: unknown): string {
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  const code = typeof cause?.code === 'string' ? cause.code : typeof (error as { code?: unknown })?.code === 'string' ? (error as { code: string }).code : undefined;
  const name = error instanceof Error ? error.name : 'error';
  return /^[A-Z0-9_]{3,30}$/.test(code ?? '') ? code! : /^[A-Za-z]{3,30}$/.test(name) ? name : 'error';
}

/** The body of a GET, as text. Fails with a message that names the source but never the address, which may hold a key. */
export async function getText(name: string, url: string, headers: Record<string, string> = {}, fetchImpl: typeof fetch = fetch): Promise<string> {
  let response: Response;
  try {
    response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: '*/*', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  } catch (error) {
    throw new NewsSourceError(`${name} did not answer (${reasonOf(error)})`);
  }
  if (!response.ok) throw new NewsSourceError(`${name} answered ${response.status}`);
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > MAX_BYTES) throw new NewsSourceError(`${name} sent too much`);
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new NewsSourceError(`${name} sent too much`);
  return text;
}

export async function getJson(name: string, url: string, headers: Record<string, string> = {}, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const text = await getText(name, url, { Accept: 'application/json', ...headers }, fetchImpl);
  try {
    return JSON.parse(text);
  } catch {
    throw new NewsSourceError(`${name} sent something that is not JSON`);
  }
}
