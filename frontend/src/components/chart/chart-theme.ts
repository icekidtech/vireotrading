import { ColorType, type CandlestickSeriesPartialOptions, type DeepPartial, type ChartOptions } from "lightweight-charts";

export interface ChartColors {
  surface: string;
  text: string;
  muted: string;
  border: string;
  up: string;
  down: string;
}

/** The colours of the active theme, read from the page's CSS variables, so the chart matches whichever theme is on. */
export function readChartColors(): ChartColors {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    surface: read("--surface", "#072e33"),
    text: read("--text", "#e8f4f6"),
    muted: read("--text-muted", "#6da5c0"),
    border: read("--border", "#294d61"),
    up: read("--up", "#2ebd85"),
    down: read("--down", "#f6465d"),
  };
}

/** `#rrggbb` or `#rgb` with an opacity, for the faint grid lines. Anything else is returned as it came. */
export function withAlpha(colour: string, alpha: number): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour)?.[1];
  if (!hex) return colour;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function chartOptions(colors: ChartColors, fontFamily: string): DeepPartial<ChartOptions> {
  return {
    // The TradingView logo is off; the page shows their notice and link as text instead (see PriceChart), as the licence allows.
    layout: { background: { type: ColorType.Solid, color: colors.surface }, textColor: colors.muted, fontFamily, fontSize: 12, attributionLogo: false },
    grid: { vertLines: { color: withAlpha(colors.border, 0.45) }, horzLines: { color: withAlpha(colors.border, 0.45) } },
    // Wide enough for the labels drawings add ("4,942.99"), so the candles don't shift sideways when one appears.
    rightPriceScale: { borderColor: colors.border, minimumWidth: 84 },
    timeScale: { borderColor: colors.border },
    crosshair: { vertLine: { color: colors.muted, labelBackgroundColor: colors.border }, horzLine: { color: colors.muted, labelBackgroundColor: colors.border } },
  };
}

export function candleOptions(colors: ChartColors): CandlestickSeriesPartialOptions {
  return {
    upColor: colors.up,
    downColor: colors.down,
    borderVisible: false,
    wickUpColor: colors.up,
    wickDownColor: colors.down,
    priceFormat: { type: "price", precision: 2, minMove: 0.01 },
  };
}
