import { Controller, Get, Query } from '@nestjs/common';
import { candlesQuerySchema, type CandlesQuery } from './market-data.schemas.js';
import { MarketDataService } from './market-data.service.js';
import { TIMEFRAMES } from './market-data.types.js';
import { SYMBOLS } from './symbols.js';

/** Market data for the chart. Needs a signed-in user, like everything else. */
@Controller('market')
export class MarketDataController {
  constructor(private readonly market: MarketDataService) {}

  @Get('symbols')
  symbols() {
    return { symbols: SYMBOLS.map(({ id, name, category, decimals }) => ({ id, name, category, decimals })), timeframes: TIMEFRAMES };
  }

  @Get('candles')
  candles(@Query({ schema: candlesQuerySchema }) query: CandlesQuery) {
    return this.market.getCandles(query.symbol.toUpperCase(), query.timeframe, query.limit, query.before);
  }
}
