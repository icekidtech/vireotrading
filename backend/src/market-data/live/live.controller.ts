import { Controller, Header, HttpException, HttpStatus, NotFoundException, Query, ServiceUnavailableException, Sse, type MessageEvent } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { finalize, interval, map, merge, Observable, takeUntil, timer } from 'rxjs';
import { z } from 'zod';
import type { User } from '../../users/users.repository.js';
import { findSymbol } from '../symbols.js';
import { LiveFeedService } from './live-feed.service.js';
import type { LiveEvent } from './live.types.js';

const querySchema = z.object({ symbol: z.string().regex(/^[A-Za-z0-9]{3,20}$/) });

/** Streams reach the browser at most this often per symbol, however fast the provider sends. */
const TICK_INTERVAL_MS = 250;
const PING_MS = 20_000;
/**
 * A stream is authenticated once, when it opens, so it must not outlive the login: it ends after this long and the
 * browser reconnects (through a fresh check). This also bounds how long a signed-out user could keep receiving prices.
 */
const MAX_STREAM_MS = 5 * 60_000;
const MAX_STREAMS_PER_USER = 4;

@Controller('market')
export class LiveController {
  private readonly open = new Map<string, number>();

  constructor(private readonly live: LiveFeedService) {}

  @Sse('stream')
  @Header('X-Accel-Buffering', 'no')
  stream(@Query({ schema: querySchema }) query: z.infer<typeof querySchema>, @CurrentUser() user: User): Observable<MessageEvent> {
    const symbol = findSymbol(query.symbol.toUpperCase());
    // Refused here, with an ordinary error, so the browser stops instead of reconnecting forever.
    if (!symbol) throw new NotFoundException('Unknown symbol');
    if (!this.live.canStream(symbol.id)) throw new ServiceUnavailableException('Live prices are not available for this market right now.');

    const count = this.open.get(user.id) ?? 0;
    if (count >= MAX_STREAMS_PER_USER) throw new HttpException('Too many open price streams. Close another tab and try again.', HttpStatus.TOO_MANY_REQUESTS);
    this.open.set(user.id, count + 1);

    const events$ = this.coalesced(this.live.watch(symbol.id));
    const pings$ = interval(PING_MS).pipe(map((): MessageEvent => ({ type: 'ping', data: {} })));

    return merge(events$, pings$).pipe(
      takeUntil(timer(MAX_STREAM_MS)),
      finalize(() => {
        const left = (this.open.get(user.id) ?? 1) - 1;
        if (left <= 0) this.open.delete(user.id);
        else this.open.set(user.id, left);
      }),
    );
  }

  /**
   * Prices are passed on at most every 250 ms, and the newest always gets through: when several arrive within the
   * window, the latest is sent as the window ends. Status changes are never held back or replaced.
   */
  private coalesced(source: Observable<LiveEvent>): Observable<MessageEvent> {
    const toMessage = (event: LiveEvent): MessageEvent => ({
      type: event.type,
      data: event.type === 'tick' ? { price: event.price, time: event.time } : { live: event.live },
    });

    return new Observable<MessageEvent>((subscriber) => {
      let lastTickAt = 0;
      let pending: LiveEvent | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const sendTick = (event: LiveEvent) => {
        lastTickAt = Date.now();
        subscriber.next(toMessage(event));
      };

      const subscription = source.subscribe({
        next: (event) => {
          if (event.type !== 'tick') {
            subscriber.next(toMessage(event));
            return;
          }
          const wait = TICK_INTERVAL_MS - (Date.now() - lastTickAt);
          if (wait <= 0) {
            clearTimeout(timer);
            timer = undefined;
            pending = undefined;
            sendTick(event);
          } else {
            pending = event;
            timer ??= setTimeout(() => {
              timer = undefined;
              if (pending) sendTick(pending);
              pending = undefined;
            }, wait);
          }
        },
        error: (error) => subscriber.error(error),
        complete: () => subscriber.complete(),
      });

      return () => {
        clearTimeout(timer);
        subscription.unsubscribe();
      };
    });
  }
}
