import { Logger } from '@nestjs/common';
import { Subject } from 'rxjs';
import type { ProviderId } from '../market-data.types.js';
import { WEB_SOCKET_OPEN, type LiveFeed, type SocketFactory, type SocketLike, type Tick } from './live.types.js';

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;
/** A connection that stayed up this long counts as healthy: the next drop starts the reconnect pause over. */
const STABLE_MS = 30_000;
/** This many short-lived connections in a row suggests the account's connection limit is being hit. */
const QUICK_DROPS_BEFORE_HINT = 3;

/**
 * What every live feed shares: open a connection only while something is watched, reconnect with a growing
 * pause when it drops, and ask again for everything watched once it is back. A provider's own protocol
 * (logging in, subscribing, reading messages) is the part each feed fills in.
 */
export abstract class BaseFeed implements LiveFeed {
  abstract readonly id: ProviderId;
  protected readonly logger: Logger;
  private readonly subject = new Subject<Tick>();
  readonly ticks$ = this.subject.asObservable();

  protected socket: SocketLike | null = null;
  /** The provider has accepted us and we can send subscriptions. */
  protected ready = false;
  protected readonly wanted = new Set<string>();
  private retryMs = FIRST_RETRY_MS;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;
  private reportedOutage = false;
  private readyAt = 0;
  private quickDrops = 0;

  constructor(
    name: string,
    private readonly makeSocket: SocketFactory,
  ) {
    this.logger = new Logger(name);
  }

  /** The address to connect to. It may carry a key, so it is never logged. */
  protected abstract url(): string;
  /** A message arrived. Call `emit()` for each price in it. */
  protected abstract handle(raw: unknown): void;
  /** The connection is open. Log in if the provider needs it, then call `markReady()`. */
  protected abstract onConnected(): void;
  protected abstract sendSubscribe(providerSymbol: string): void;
  protected abstract sendUnsubscribe(providerSymbol: string): void;
  /** Called when the connection closes, to stop timers. */
  protected onDisconnected(): void {}

  watch(providerSymbol: string): void {
    if (this.wanted.has(providerSymbol)) return;
    this.wanted.add(providerSymbol);
    if (this.ready) this.sendSubscribe(providerSymbol);
    else this.connect();
  }

  unwatch(providerSymbol: string): void {
    if (!this.wanted.delete(providerSymbol)) return;
    if (this.ready) this.sendUnsubscribe(providerSymbol);
    if (this.wanted.size === 0) this.disconnect(); // nothing left to watch: do not keep paying for a connection
  }

  close(): void {
    this.closed = true;
    this.wanted.clear();
    this.disconnect();
  }

  /** The provider has accepted us: subscribe to everything watched. */
  protected markReady(): void {
    this.ready = true;
    this.readyAt = Date.now(); // the reconnect pause is reset only once the connection has proved stable (see onclose)
    if (this.reportedOutage) this.logger.log('Live prices are back');
    this.reportedOutage = false;
    for (const symbol of this.wanted) this.sendSubscribe(symbol);
  }

  protected emit(tick: Tick): void {
    this.subject.next(tick);
  }

  protected send(message: unknown): void {
    if (this.socket?.readyState === WEB_SOCKET_OPEN) this.socket.send(JSON.stringify(message));
  }

  private connect(): void {
    if (this.closed || this.socket || this.wanted.size === 0) return;
    clearTimeout(this.retryTimer);
    let socket: SocketLike;
    try {
      socket = this.makeSocket(this.url());
    } catch {
      this.scheduleRetry();
      return;
    }
    this.socket = socket;
    socket.onopen = () => this.onConnected();
    socket.onmessage = (event) => {
      try {
        this.handle(event.data);
      } catch {
        // One bad message must not take the feed down.
      }
    };
    socket.onerror = () => {
      // The close that follows is what we react to; details could include the address, so they are not logged.
    };
    socket.onclose = () => {
      this.socket = null;
      this.ready = false;
      this.onDisconnected();
      this.noteLifetime();
      if (!this.closed && this.wanted.size > 0) {
        if (!this.reportedOutage) this.logger.warn('Live prices disconnected; reconnecting');
        this.reportedOutage = true;
        this.scheduleRetry();
      }
    };
  }

  /** A healthy connection starts the reconnect pause over; repeated short ones are reported, with a likely cause. */
  private noteLifetime(): void {
    if (this.readyAt === 0) return; // it never got as far as being ready
    const lived = Date.now() - this.readyAt;
    this.readyAt = 0;
    if (lived >= STABLE_MS) {
      this.retryMs = FIRST_RETRY_MS;
      this.quickDrops = 0;
    } else if (++this.quickDrops === QUICK_DROPS_BEFORE_HINT) {
      this.logger.warn(
        'Live prices keep disconnecting soon after connecting. Many plans allow only one connection per account: check that no other copy of the app (or another machine) is using the same keys.',
      );
    }
  }

  private disconnect(): void {
    clearTimeout(this.retryTimer);
    const socket = this.socket;
    this.socket = null;
    this.ready = false;
    this.onDisconnected();
    if (socket) {
      socket.onclose = null;
      socket.onmessage = null;
      socket.close();
    }
  }

  private scheduleRetry(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), this.retryMs);
    this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
  }
}
