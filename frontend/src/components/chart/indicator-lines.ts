import { HistogramSeries, LineSeries, type IChartApi, type IPriceLine, type ISeriesApi, type LineStyle, type SeriesType, type UTCTimestamp } from "lightweight-charts";
import { LINE_STYLE_CODE } from "@/lib/drawings";
import { chartPriceFormat } from "@/lib/precision";
import { bollinger, DEFAULT_COLOR2, macd, movingAverage, rsi, volumeBars, vwap, type Indicator, type LinePoint, type PricePoint } from "@/lib/indicators";

// Draws each kind of indicator on the chart as line and column series. An indicator is one or more series, on the price
// chart or together in a pane of their own below it.

const UP = "#2ebd85";
const DOWN = "#f6465d";
const LEVEL = "#8a98a2";

type Anyseries = ISeriesApi<SeriesType>;

export interface Handle {
  series: Anyseries[];
  /** Brings the lines in step with the indicator's settings and look, and the candles. */
  apply(indicator: Indicator, candles: readonly PricePoint[]): void;
}

const points = (line: LinePoint[]) => line.map((point) => ({ time: point.time as UTCTimestamp, value: point.value }));
const width = (value: number) => value as 1 | 2 | 3 | 4;
const lineLook = (indicator: Indicator, color = indicator.style.color) => ({ color, lineWidth: width(indicator.style.width), lineStyle: LINE_STYLE_CODE[indicator.style.line] as LineStyle });
const quiet = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false } as const;

/** Makes the series an indicator needs, in the price chart (pane 0) or in a pane further down. */
export function createHandle(chart: IChartApi, indicator: Indicator, paneIndex: number): Handle {
  const pane = Math.min(paneIndex, chart.panes().length);
  const line = (options: object = quiet) => chart.addSeries(LineSeries, options, pane);

  switch (indicator.kind) {
    case "moving-average": {
      const average = line();
      return {
        series: [average],
        apply: (current, candles) => {
          if (current.kind !== "moving-average") return;
          average.applyOptions({ ...lineLook(current), priceFormat: chartPriceFormat() });
          average.setData(points(movingAverage(candles, current.params)));
        },
      };
    }

    case "bollinger": {
      const upper = line();
      const lower = line();
      const basis = line();
      return {
        series: [upper, lower, basis],
        apply: (current, candles) => {
          if (current.kind !== "bollinger") return;
          const bands = bollinger(candles, current.params);
          for (const edge of [upper, lower]) edge.applyOptions({ ...lineLook(current), priceFormat: chartPriceFormat() });
          basis.applyOptions({ ...lineLook(current, current.style.color2 ?? DEFAULT_COLOR2), priceFormat: chartPriceFormat() });
          upper.setData(points(bands.upper));
          lower.setData(points(bands.lower));
          basis.setData(points(bands.basis));
        },
      };
    }

    case "vwap": {
      const average = line();
      return {
        series: [average],
        apply: (current, candles) => {
          if (current.kind !== "vwap") return;
          average.applyOptions({ ...lineLook(current), priceFormat: chartPriceFormat() });
          average.setData(points(vwap(candles, current.params)));
        },
      };
    }

    case "rsi": {
      const strength = line({
        lastValueVisible: true,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
        priceFormat: { type: "price", precision: 1, minMove: 0.1 },
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }), // always the whole scale, 0 to 100
      });
      const levels: IPriceLine[] = [70, 50, 30].map((price) =>
        strength.createPriceLine({ price, color: LEVEL, lineWidth: 1, lineStyle: price === 50 ? 1 : 2, axisLabelVisible: price !== 50, title: "" }),
      );
      return {
        series: [strength],
        apply: (current, candles) => {
          if (current.kind !== "rsi") return;
          strength.applyOptions(lineLook(current));
          strength.setData(points(rsi(candles, current.params)));
          void levels;
        },
      };
    }

    case "macd": {
      const gap = chart.addSeries(HistogramSeries, { lastValueVisible: false, priceLineVisible: false, priceFormat: { type: "price", precision: 2, minMove: 0.01 } }, pane);
      const fast = line({ ...quiet, lastValueVisible: true });
      const signal = line();
      return {
        series: [gap, fast, signal],
        apply: (current, candles) => {
          if (current.kind !== "macd") return;
          const lines = macd(candles, current.params);
          gap.applyOptions({ priceFormat: chartPriceFormat() });
          fast.applyOptions({ ...lineLook(current), priceFormat: chartPriceFormat() });
          signal.applyOptions({ ...lineLook(current, current.style.color2 ?? DEFAULT_COLOR2), priceFormat: chartPriceFormat() });
          gap.setData(lines.histogram.map((point) => ({ time: point.time as UTCTimestamp, value: point.value, color: point.value >= 0 ? `${UP}aa` : `${DOWN}aa` })));
          fast.setData(points(lines.macd));
          signal.setData(points(lines.signal));
        },
      };
    }

    case "volume": {
      const bars = chart.addSeries(HistogramSeries, { lastValueVisible: false, priceLineVisible: false, priceFormat: { type: "volume" } }, pane);
      return {
        series: [bars],
        apply: (current, candles) => {
          if (current.kind !== "volume") return;
          bars.setData(volumeBars(candles).map((bar) => ({ time: bar.time as UTCTimestamp, value: bar.value, color: bar.up ? `${UP}99` : `${DOWN}99` })));
        },
      };
    }
  }
}
