import { Controller, Get, Query } from '@nestjs/common';
import { candlesQuerySchema, quotesQuerySchema, type CandlesQuery, type QuotesQuery } from './market-data.schemas.js';
import { MarketDataService } from './market-data.service.js';
import { TIMEFRAMES } from './market-data.types.js';
import { marketSession } from './market-hours.js';
import { QuotesService } from './quotes.service.js';
import { SYMBOLS } from './symbols.js';

/** Market data for the chart. Needs a signed-in user, like everything else. */
@Controller('market')
export class MarketDataController {
  constructor(
    private readonly market: MarketDataService,
    private readonly quotes: QuotesService,
  ) {}

  @Get('symbols')
  symbols() {
    return { symbols: SYMBOLS.map(({ id, name, category, decimals }) => ({ id, name, category, decimals })), timeframes: TIMEFRAMES };
  }

  /** Which markets are trading now and when the closed ones open: worked out from the clock, so it costs no provider call. */
  @Get('status')
  status() {
    const now = Date.now();
    return { markets: SYMBOLS.map((symbol) => ({ id: symbol.id, name: symbol.name, category: symbol.category, ...marketSession(symbol, now) })) };
  }

  /** The latest price and the change since yesterday's close for some markets (the watchlist). */
  @Get('quotes')
  async latest(@Query({ schema: quotesQuerySchema }) query: QuotesQuery) {
    return { quotes: await this.quotes.getQuotes(query.symbols) };
  }

  @Get('candles')
  candles(@Query({ schema: candlesQuerySchema }) query: CandlesQuery) {
    return this.market.getCandles(query.symbol.toUpperCase(), query.timeframe, query.limit, query.before);
  }
}
