import { z } from 'zod';
import { BaseFeed } from './base-feed.js';
import type { SocketFactory } from './live.types.js';

const STREAM_URL = 'wss://stream.data.alpaca.markets/v1beta3/crypto/us';

const messageSchema = z.object({ T: z.string() }).loose();
const quoteSchema = z.object({ T: z.literal('q'), S: z.string(), bp: z.number(), ap: z.number(), t: z.string() });

/**
 * Live Bitcoin prices from Alpaca. Alpaca's own trades are rare, but its bid and ask quotes arrive about twice a
 * second, so the live price is the midpoint of the best bid and ask.
 */
export class AlpacaFeed extends BaseFeed {
  readonly id = 'alpaca' as const;

  constructor(
    private readonly credentials: { keyId: string; secretKey: string },
    makeSocket: SocketFactory,
  ) {
    super('AlpacaFeed', makeSocket);
  }

  protected url() {
    return STREAM_URL;
  }

  protected onConnected() {
    // Alpaca greets first ("connected"), and only then accepts a login: see handle().
  }

  protected handle(raw: unknown) {
    if (typeof raw !== 'string') return;
    const messages: unknown = JSON.parse(raw);
    if (!Array.isArray(messages)) return;

    for (const item of messages) {
      const base = messageSchema.safeParse(item);
      if (!base.success) continue;
      const message = base.data;

      if (message.T === 'success' && message.msg === 'connected') {
        this.send({ action: 'auth', key: this.credentials.keyId, secret: this.credentials.secretKey });
      } else if (message.T === 'success' && message.msg === 'authenticated') {
        this.markReady();
      } else if (message.T === 'error') {
        // Typically "connection limit exceeded" (one connection per account on the free plan) or a bad key.
        this.logger.warn(`Alpaca live stream reported an error (code ${String(message.code)})`);
      } else if (message.T === 'q') {
        const quote = quoteSchema.safeParse(message);
        if (!quote.success || quote.data.bp <= 0 || quote.data.ap <= 0) continue;
        const time = Date.parse(quote.data.t);
        if (Number.isNaN(time)) continue;
        this.emit({ symbol: quote.data.S, price: (quote.data.bp + quote.data.ap) / 2, time });
      }
    }
  }

  protected sendSubscribe(providerSymbol: string) {
    this.send({ action: 'subscribe', quotes: [providerSymbol] });
  }

  protected sendUnsubscribe(providerSymbol: string) {
    this.send({ action: 'unsubscribe', quotes: [providerSymbol] });
  }
}
