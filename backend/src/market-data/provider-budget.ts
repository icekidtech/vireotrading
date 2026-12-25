import type { CacheStore } from '../cache/cache.store.js';
import type { ProviderId } from './market-data.types.js';

/** How long a market counts as "in use" after someone last asked for it. */
const ACTIVE_FOR_SECONDS = 120;
/** A market is noted as in use at most this often, so busy charts do not write to the cache on every request. */
const NOTE_EVERY_MS = 20_000;

/**
 * A provider's calls per minute, shared fairly between the markets people are looking at.
 *
 * The plans allow only a few calls a minute in all (Twelve Data: seven, for seven markets). First come first served
 * lets whoever clicks first use them up, and the other markets then show nothing. Instead each market in use is
 * guaranteed an equal share of the minute (seven markets, one call each). A market may also use more than its share,
 * but only the calls that the other markets in use are not going to need: their unused shares are held back.
 * With only one market in use, it can have the whole budget.
 */
export class ProviderBudget {
  private readonly noted = new Map<string, number>();

  constructor(
    private readonly cache: CacheStore,
    private readonly callsPerMinute: Record<ProviderId, number>,
    /** The markets a provider covers: what the shares are divided between. */
    private readonly marketsOf: (provider: ProviderId) => string[],
    /** Calls a provider allows in a day (UTC), where its plan has such a cap. */
    private readonly callsPerDay: Partial<Record<ProviderId, number>> = {},
  ) {}

  /** Records that someone is looking at this market, so it is counted when the minute's calls are shared out. */
  async noteInUse(provider: ProviderId, market: string): Promise<void> {
    const id = `${provider}:${market}`;
    const now = Date.now();
    if (now - (this.noted.get(id) ?? 0) < NOTE_EVERY_MS) return;
    this.noted.set(id, now);
    await this.cache.set(`md:active:${id}`, '1', ACTIVE_FOR_SECONDS);
  }

  /**
   * Takes `cost` calls for this market from the minute's budget, if the share rules allow it. Returns false (and takes
   * nothing) when they don't: the caller then must not call the provider.
   */
  async take(provider: ProviderId, market: string, cost: number): Promise<boolean> {
    const limit = this.callsPerMinute[provider];
    const charge = Math.min(cost, limit);
    const minute = Math.floor(Date.now() / 60_000);
    const totalKey = `md:budget:${provider}:${minute}`;
    const marketKey = (id: string) => `md:budget:${provider}:${id}:${minute}`;
    const read = async (key: string) => Number((await this.cache.get(key)) ?? 0);

    // The markets in use, this one included.
    const inUse: string[] = [];
    for (const id of this.marketsOf(provider)) {
      if (id === market || (await this.cache.get(`md:active:${provider}:${id}`)) !== null) inUse.push(id);
    }
    const share = Math.max(1, Math.floor(limit / inUse.length));

    const total = await read(totalKey);
    if (total + charge > limit) return false;

    // The day's cap comes first: once it is used, nothing more is fetched until UTC midnight.
    const dayLimit = this.callsPerDay[provider];
    const dayKey = `md:budget:${provider}:day:${new Date().toISOString().slice(0, 10)}`;
    if (dayLimit !== undefined && (await read(dayKey)) + charge > dayLimit) return false;

    const own = await read(marketKey(market));
    if (own + charge > share) {
      // Past its own share: only what the other markets in use will not need.
      let held = 0;
      for (const id of inUse) if (id !== market) held += Math.max(0, share - (await read(marketKey(id))));
      if (total + charge + held > limit) return false;
    }

    // Take it. Two requests may get here together, so the hard limit is checked again on the count itself.
    const now = await this.cache.increment(totalKey, 90, charge);
    if (now > limit) {
      await this.cache.increment(totalKey, 90, -charge);
      return false;
    }
    if (dayLimit !== undefined) {
      const today = await this.cache.increment(dayKey, 26 * 3600, charge);
      if (today > dayLimit) {
        await this.cache.increment(dayKey, 26 * 3600, -charge);
        await this.cache.increment(totalKey, 90, -charge);
        return false;
      }
    }
    await this.cache.increment(marketKey(market), 90, charge);
    return true;
  }
}
