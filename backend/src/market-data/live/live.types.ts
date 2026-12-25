import type { Observable } from 'rxjs';
import type { ProviderId } from '../market-data.types.js';

/** One live price. `symbol` is the provider's own name for the instrument until the service maps it to ours. */
export interface Tick {
  symbol: string;
  price: number;
  /** Milliseconds since 1970, UTC, as the provider reports it. */
  time: number;
}

/** The part of a WebSocket the feeds use, so tests can stand in for the network. Node's own WebSocket fits it. */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(): void;
}
export type SocketFactory = (url: string) => SocketLike;

/** A live source of prices from one provider: one connection, shared by everyone watching. */
export interface LiveFeed {
  readonly id: ProviderId;
  readonly ticks$: Observable<Tick>;
  /** Starts (or keeps) receiving prices for this instrument. Counted by the service, not here. */
  watch(providerSymbol: string): void;
  unwatch(providerSymbol: string): void;
  /** The provider has said its plan will not stream this instrument, so it will not be asked for again (until the app restarts). */
  refuses?(providerSymbol: string): boolean;
  /** Stops reconnecting and closes the connection. */
  close(): void;
}

/** What a watcher of one instrument receives. */
export type LiveEvent = { type: 'tick'; price: number; time: number } | { type: 'status'; live: boolean };

export const LIVE_FEEDS = Symbol('LIVE_FEEDS');
export const WEB_SOCKET_OPEN = 1;
