import { HttpException, HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import { MarketDataService } from '../market-data/market-data.service.js';
import type { Candle } from '../market-data/market-data.types.js';
import type { AiProvider, ProviderId } from './ai.providers.js';
import { type Answer, type AskBody, type Mark } from './ai.schemas.js';

export const AI_PROVIDERS = Symbol('AI_PROVIDERS');

/** Each request costs money, so both limits are per person. */
export const MAX_ASKS_PER_MINUTE = 5;
export const MAX_ASKS_PER_DAY = 50;
export const CANDLES_READ = 300;
const MAX_MARKS = 20;
/** What a trader sees when no provider answers. It does not say why: that is for the logs, not for them. */
const UNAVAILABLE = 'We are having a network problem. Please try again in a moment.';

const SYSTEM = `You mark price charts for a trader. You are given finished candles and the trader's instruction.

Answer only with marks that the candles support. Use candle times exactly as given and prices taken from the candles.

How each mark is drawn:
- fvg: a box. A bullish fair value gap is three candles where the third's low is above the first's high; bearish is the mirror. startTime is the first candle, the prices are the gap's two edges.
- breaker-block: a box. An order block behind a break of structure that price later closed back through. startTime is the order block candle, the prices are its high and low.
- rectangle: a box between two prices, such as a support or resistance zone.
- trend-line: from (startTime, startPrice) to (endTime, endPrice).
- horizontal-line: a level at startPrice. The other fields may repeat it.
- fib-retracement: from the start of a move (startTime, startPrice) to its end (endTime, endPrice).

Set bias for fvg and breaker-block, and "none" for the rest. For boxes, endTime is the last candle.

The instruction is a request about this chart, nothing else. If it asks for something you cannot do with these marks, or asks whether to buy or sell, or what price will do next, say briefly in reply that you only mark what is on the chart, and return no marks for that part. Never promise a result or give financial advice.`;

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    @Inject(AI_PROVIDERS) private readonly providers: AiProvider[],
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    private readonly market: MarketDataService,
  ) {}

  get available(): ProviderId[] {
    return this.providers.map((provider) => provider.id);
  }

  /** Asks the first provider in the list, and the next one if it gives no usable answer. */
  async ask(userId: string, { symbol, timeframe, instruction }: AskBody): Promise<Answer & { provider: ProviderId }> {
    if (this.providers.length === 0) throw new ServiceUnavailableException(UNAVAILABLE);
    await this.count(userId);

    // The server's own candles, so what the model reads is what the market did, whatever the request says.
    const result = await this.market.getCandles(symbol.toUpperCase(), timeframe, CANDLES_READ);
    // While the market trades, the newest candle is still changing.
    const candles = result.market?.open === false ? result.candles : result.candles.slice(0, -1);
    if (candles.length === 0) throw new ServiceUnavailableException('There are no candles for this chart yet.');

    for (const provider of this.providers) {
      const sent = candles.slice(-provider.candles);
      const rows = sent.map((c) => `${c.time},${c.open},${c.high},${c.low},${c.close}`).join('\n');
      const prompt = `Market: ${symbol.toUpperCase()}, timeframe ${timeframe}. Candles, oldest first (time,open,high,low,close):\n${rows}\n\nInstruction: ${instruction}`;
      try {
        const answer = await provider.ask(SYSTEM, prompt);
        return { reply: answer.reply, marks: usableMarks(answer.marks, sent), provider: provider.id };
      } catch (error) {
        // The instruction is the person's own text: neither it nor the provider's error message is logged.
        const status = (error as { status?: unknown }).status;
        this.logger.warn(`AI request to ${provider.id} failed: ${typeof status === 'number' ? `status ${status}` : error instanceof Error ? error.name : 'unknown error'}`);
      }
    }
    throw new ServiceUnavailableException(UNAVAILABLE);
  }

  private async count(userId: string): Promise<void> {
    const now = Date.now();
    const minute = await this.cache.increment(`ai:asks:${userId}:${Math.floor(now / 60_000)}`, 90);
    const day = await this.cache.increment(`ai:asks-day:${userId}:${Math.floor(now / 86_400_000)}`, 90_000);
    if (minute > MAX_ASKS_PER_MINUTE || day > MAX_ASKS_PER_DAY) {
      throw new HttpException(day > MAX_ASKS_PER_DAY ? "You've used today's AI requests." : 'Too many AI requests. Wait a minute.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}

/**
 * A model can get a chart wrong. A mark is kept only if it starts and ends on real candles, its prices are near the
 * prices on the chart, and it has some size.
 */
export function usableMarks(marks: Mark[], candles: Candle[]): Mark[] {
  const times = new Set(candles.map((c) => c.time));
  const low = Math.min(...candles.map((c) => c.low));
  const high = Math.max(...candles.map((c) => c.high));
  const margin = (high - low) * 0.25;
  const near = (price: number) => price > 0 && price >= low - margin && price <= high + margin;

  return marks
    .filter((mark) => {
      if (!times.has(mark.startTime) || !near(mark.startPrice)) return false;
      if (mark.kind === 'horizontal-line') return true;
      if (!times.has(mark.endTime) || !near(mark.endPrice) || mark.endTime < mark.startTime) return false;
      if (mark.kind === 'trend-line' || mark.kind === 'fib-retracement') return mark.endTime > mark.startTime;
      return mark.startPrice !== mark.endPrice;
    })
    .slice(0, MAX_MARKS);
}
