import { z } from 'zod';
import { BaseFeed } from './base-feed.js';
import type { SocketFactory } from './live.types.js';

const priceSchema = z.object({ event: z.literal('price'), symbol: z.string(), price: z.number(), timestamp: z.number() });
const eventSchema = z.object({ event: z.string() }).loose();

const HEARTBEAT_MS = 10_000; // Twelve Data drops a connection that stays silent

/** Live gold (and other metals and forex) prices from Twelve Data. */
export class TwelveDataFeed extends BaseFeed {
  readonly id = 'twelvedata' as const;
  private heartbeat: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly apiKey: string,
    makeSocket: SocketFactory,
  ) {
    super('TwelveDataFeed', makeSocket);
  }

  /** Twelve Data takes the key in the address, so this value must never be logged. */
  protected url() {
    return `wss://ws.twelvedata.com/v1/quotes/price?apikey=${encodeURIComponent(this.apiKey)}`;
  }

  protected onConnected() {
    // There is no separate login: the key in the address is it.
    this.markReady();
    clearInterval(this.heartbeat);
    this.heartbeat = setInterval(() => this.send({ action: 'heartbeat' }), HEARTBEAT_MS);
  }

  protected onDisconnected() {
    clearInterval(this.heartbeat);
  }

  protected handle(raw: unknown) {
    if (typeof raw !== 'string') return;
    const base = eventSchema.safeParse(JSON.parse(raw));
    if (!base.success) return;

    if (base.data.event === 'price') {
      const price = priceSchema.safeParse(base.data);
      if (!price.success || price.data.price <= 0) return;
      this.emit({ symbol: price.data.symbol, price: price.data.price, time: price.data.timestamp * 1000 });
    } else if (base.data.event === 'subscribe-status' && Array.isArray(base.data.fails) && base.data.fails.length > 0) {
      // The plan does not include live prices for this instrument, or the limit of instruments was reached.
      this.logger.warn(`Twelve Data would not stream ${base.data.fails.map((f: { symbol?: string }) => f.symbol).join(', ')}`);
    }
  }

  protected sendSubscribe(providerSymbol: string) {
    this.send({ action: 'subscribe', params: { symbols: providerSymbol } });
  }

  protected sendUnsubscribe(providerSymbol: string) {
    this.send({ action: 'unsubscribe', params: { symbols: providerSymbol } });
  }
}
