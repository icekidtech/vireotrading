import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { Observable, type Subscription } from 'rxjs';
import { findSymbol, SYMBOLS } from '../symbols.js';
import { LIVE_FEEDS, type LiveEvent, type LiveFeed, type Tick } from './live.types.js';

/** How long a price may be quiet before the symbol stops counting as live (a closed market sends nothing). */
const LIVE_WITHIN_MS = 20_000;
const STATUS_CHECK_MS = 5000;
/** After the last watcher leaves, the feed stays subscribed a little, so a page reload does not reconnect. */
const IDLE_GRACE_MS = 30_000;
/**
 * Whether a provider's instruments are all kept subscribed from the moment the app starts, whether or not anyone is
 * watching. Then the latest price of every market is already here when someone opens it, and the chart says Live at
 * once instead of waiting for the first price to arrive. Turn a provider off if its plan allows too few live instruments.
 */
const KEEP_LIVE: Record<LiveFeed['id'], boolean> = { twelvedata: true, alpaca: true };

interface Watched {
  watchers: number;
  /** The provider has been asked for this instrument and not yet told to stop. */
  subscribed: boolean;
  /** Kept subscribed even with nobody watching (see KEEP_LIVE). */
  permanent?: boolean;
  last?: { price: number; time: number; receivedAt: number };
  idleTimer?: ReturnType<typeof setTimeout>;
}

/**
 * Live prices for the chart. One connection per provider is shared by everyone: the first person to watch an
 * instrument subscribes to it, and it is dropped shortly after the last person leaves.
 */
@Injectable()
export class LiveFeedService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(LiveFeedService.name);
  private readonly watched = new Map<string, Watched>();
  private readonly subscriptions: Subscription[] = [];
  private readonly listeners = new Map<string, Set<(tick: Tick) => void>>();

  constructor(@Inject(LIVE_FEEDS) private readonly feeds: LiveFeed[]) {
    for (const feed of feeds) {
      this.subscriptions.push(
        feed.ticks$.subscribe((tick) => {
          // The feed reports the provider's name for the instrument; the rest of the app uses its own.
          const symbol = this.appSymbolFor(feed.id, tick.symbol);
          if (!symbol) return;
          const entry = this.watched.get(symbol);
          if (entry) entry.last = { price: tick.price, time: tick.time, receivedAt: Date.now() };
          for (const listener of this.listeners.get(symbol) ?? []) listener({ ...tick, symbol });
        }),
      );
    }
  }

  /** Subscribes every instrument of the providers that are kept live, so their prices are flowing before anyone asks. */
  onApplicationBootstrap() {
    for (const feed of this.feeds) {
      if (!KEEP_LIVE[feed.id]) continue;
      for (const symbol of SYMBOLS) {
        if (symbol.provider !== feed.id) continue;
        const entry = this.watched.get(symbol.id) ?? { watchers: 0, subscribed: false };
        entry.permanent = true;
        this.watched.set(symbol.id, entry);
        if (!entry.subscribed) {
          entry.subscribed = true;
          feed.watch(symbol.providerSymbol);
        }
      }
    }
  }

  /** The last price received for a symbol, and when it arrived here; undefined if none has come since the app started. */
  latest(symbolId: string): { price: number; time: number; receivedAt: number } | undefined {
    return this.watched.get(symbolId)?.last;
  }

  /** Whether a live feed exists at all for this symbol (its provider's key may be missing). */
  canStream(symbolId: string): boolean {
    const symbol = findSymbol(symbolId);
    const feed = symbol && this.feeds.find((candidate) => candidate.id === symbol.provider);
    return Boolean(symbol && feed && !feed.refuses?.(symbol.providerSymbol));
  }

  /** Prices and live/not-live changes for one symbol. Subscribing starts the upstream feed; unsubscribing may stop it. */
  watch(symbolId: string): Observable<LiveEvent> {
    return new Observable<LiveEvent>((subscriber) => {
      const symbol = findSymbol(symbolId);
      const feed = symbol && this.feeds.find((candidate) => candidate.id === symbol.provider);
      if (!symbol || !feed) {
        subscriber.next({ type: 'status', live: false });
        subscriber.complete();
        return;
      }

      const entry = this.watched.get(symbolId) ?? { watchers: 0, subscribed: false };
      this.watched.set(symbolId, entry);
      clearTimeout(entry.idleTimer);
      entry.idleTimer = undefined;
      entry.watchers++;
      if (!entry.subscribed) {
        entry.subscribed = true;
        feed.watch(symbol.providerSymbol);
      }

      let live = false;
      const setLive = (next: boolean) => {
        if (next !== live) subscriber.next({ type: 'status', live: (live = next) });
      };
      const isRecent = () => entry.last !== undefined && Date.now() - entry.last.receivedAt < LIVE_WITHIN_MS;

      // Whoever arrives first gets the last known price at once, so the chart does not wait for the next tick.
      subscriber.next({ type: 'status', live: false });
      if (entry.last && isRecent()) {
        subscriber.next({ type: 'tick', price: entry.last.price, time: entry.last.time });
        setLive(true);
      }

      const listener = (tick: Tick) => {
        subscriber.next({ type: 'tick', price: tick.price, time: tick.time });
        setLive(true);
      };
      const set = this.listeners.get(symbolId) ?? new Set();
      set.add(listener);
      this.listeners.set(symbolId, set);

      const statusTimer = setInterval(() => setLive(isRecent()), STATUS_CHECK_MS);

      return () => {
        clearInterval(statusTimer);
        set.delete(listener);
        if (--entry.watchers === 0 && !entry.permanent) {
          entry.idleTimer = setTimeout(() => {
            feed.unwatch(symbol.providerSymbol);
            this.watched.delete(symbolId);
          }, IDLE_GRACE_MS);
        }
      };
    });
  }

  onApplicationShutdown() {
    for (const subscription of this.subscriptions) subscription.unsubscribe();
    for (const entry of this.watched.values()) clearTimeout(entry.idleTimer);
    for (const feed of this.feeds) feed.close();
    this.logger.log('Live feeds closed');
  }

  private appSymbolFor(provider: LiveFeed['id'], providerSymbol: string): string | undefined {
    for (const id of this.watched.keys()) {
      const symbol = findSymbol(id);
      if (symbol?.provider === provider && symbol.providerSymbol === providerSymbol) return id;
    }
    return undefined;
  }
}
