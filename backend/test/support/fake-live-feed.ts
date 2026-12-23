import { Subject } from 'rxjs';
import type { ProviderId } from '../../src/market-data/market-data.types.js';
import type { LiveFeed, Tick } from '../../src/market-data/live/live.types.js';

/** A live feed driven by the test: it records what is watched and sends the prices it is told to. */
export class FakeLiveFeed implements LiveFeed {
  private readonly subject = new Subject<Tick>();
  readonly ticks$ = this.subject.asObservable();
  watched: string[] = [];
  unwatched: string[] = [];
  closed = false;

  constructor(readonly id: ProviderId) {}

  watch(providerSymbol: string) {
    this.watched.push(providerSymbol);
  }
  unwatch(providerSymbol: string) {
    this.unwatched.push(providerSymbol);
  }
  close() {
    this.closed = true;
  }

  push(providerSymbol: string, price: number, time = Date.now()) {
    this.subject.next({ symbol: providerSymbol, price, time });
  }
}
