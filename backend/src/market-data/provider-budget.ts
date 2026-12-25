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
    /** Calls per minute that ONE key of the provider allows. */
    private readonly callsPerMinute: Record<ProviderId, number>,
    /** The markets a provider covers: what the shares are divided between. */
    private readonly marketsOf: (provider: ProviderId) => string[],
    /** Calls ONE key of a provider allows in a day (UTC), where its plan has such a cap. */
    private readonly callsPerDay: Partial<Record<ProviderId, number>> = {},
    /** The key slots a provider has (1, 2, 3). Each has its own minute and day counts; the shares are worked out over all of them. */
    private readonly slotsOf: (provider: ProviderId) => readonly number[] = () => [1],
  ) {}

  /** Records that someone is looking at this market, so it is counted when the minute's calls are shared out. */
  async noteInUse(provider: ProviderId, market: string): Promise<void> {
    const id = `${provider}:${market}`;
    const now = Date.now();
    if (now - (this.noted.get(id) ?? 0) < NOTE_EVERY_MS) return;
    this.noted.set(id, now);
    await this.cache.set(`md:active:${id}`, '1', ACTIVE_FOR_SECONDS);
  }

  /** Whether the budget allows `cost` calls now. See `takeSlot`. */
  async take(provider: ProviderId, market: string, cost: number): Promise<boolean> {
    return (await this.takeSlot(provider, market, cost)) !== null;
  }

  /** Stops using one key until its limit resets: it said it is out of calls, whatever our own count says. */
  async markSlotOff(provider: ProviderId, slot: number, resets: 'minute' | 'day'): Promise<void> {
    const now = Date.now();
    const next = resets === 'minute' ? (Math.floor(now / 60_000) + 1) * 60_000 : Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1);
    await this.cache.set(`md:slot-off:${provider}:${slot}`, '1', Math.max(1, Math.ceil((next - now) / 1000) + 1));
  }

  /**
   * Takes `cost` calls for this market from the budget, if the share rules allow it, and says which key slot to use.
   * Returns null (and takes nothing) when they don't: the caller then must not call the provider.
   * The limits are per key; with several keys the budget is the sum, and each call goes to a key that still has room.
   */
  async takeSlot(provider: ProviderId, market: string, cost: number): Promise<number | null> {
    const perKey = this.callsPerMinute[provider];
    const slots: number[] = [];
    for (const slot of this.slotsOf(provider)) if ((await this.cache.get(`md:slot-off:${provider}:${slot}`)) === null) slots.push(slot);
    if (slots.length === 0) return null;

    const limit = perKey * slots.length;
    const charge = Math.min(cost, perKey);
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
    if (total + charge > limit) return null;

    const own = await read(marketKey(market));
    if (own + charge > share) {
      // Past its own share: only what the other markets in use will not need.
      let held = 0;
      for (const id of inUse) if (id !== market) held += Math.max(0, share - (await read(marketKey(id))));
      if (total + charge + held > limit) return null;
    }

    // Take it. Two requests may get here together, so the hard limit is checked again on the count itself.
    const now = await this.cache.increment(totalKey, 90, charge);
    if (now > limit) {
      await this.cache.increment(totalKey, 90, -charge);
      return null;
    }
    const slot = await this.reserveSlot(provider, slots, charge, minute);
    if (slot === null) {
      await this.cache.increment(totalKey, 90, -charge);
      return null;
    }
    await this.cache.increment(marketKey(market), 90, charge);
    return slot;
  }

  /** The key with the most of its day left that still has room this minute; its counts are taken atomically. */
  private async reserveSlot(provider: ProviderId, slots: number[], charge: number, minute: number): Promise<number | null> {
    const perKey = this.callsPerMinute[provider];
    const dayLimit = this.callsPerDay[provider];
    const day = new Date().toISOString().slice(0, 10);
    const dayKey = (slot: number) => `md:budget:${provider}:day:${slot}:${day}`;
    const used = new Map<number, number>();
    for (const slot of slots) used.set(slot, Number((await this.cache.get(dayKey(slot))) ?? 0));
    const order = [...slots].sort((a, b) => used.get(a)! - used.get(b)! || a - b);

    for (const slot of order) {
      if (dayLimit !== undefined && used.get(slot)! + charge > dayLimit) continue;
      const minuteKey = `md:budget:${provider}:slot:${slot}:${minute}`;
      if ((await this.cache.increment(minuteKey, 90, charge)) > perKey) {
        await this.cache.increment(minuteKey, 90, -charge);
        continue;
      }
      if (dayLimit !== undefined && (await this.cache.increment(dayKey(slot), 26 * 3600, charge)) > dayLimit) {
        await this.cache.increment(dayKey(slot), 26 * 3600, -charge);
        await this.cache.increment(minuteKey, 90, -charge);
        continue;
      }
      return slot;
    }
    return null;
  }
}
