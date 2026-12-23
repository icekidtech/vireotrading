"use client";

import {
  CandlestickSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  candlesResponseSchema,
  changeFromPrevious,
  INITIAL_CANDLES,
  candlesToApply,
  mergeCandles,
  nextRefreshDelayMs,
  OLDER_PAGE_CANDLES,
  TIMEFRAMES,
  type Candle,
  type CandlesResponse,
  type MarketSymbol,
  type Timeframe,
} from "@/lib/market";
import { candleOptions, chartOptions, readChartColors } from "./chart-theme";
import styles from "./PriceChart.module.css";

const LOAD_OLDER_WHEN_WITHIN = 30; // candles from the left edge
const SHOW_ON_OPEN = 120;

const price = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

class LoadError extends Error {
  constructor(readonly status: number) {
    super(`Request failed with ${status}`);
  }
}

async function loadCandles(params: { symbol: string; timeframe: Timeframe; limit: number; before?: number }, signal?: AbortSignal): Promise<CandlesResponse> {
  const query = new URLSearchParams({ symbol: params.symbol, timeframe: params.timeframe, limit: String(params.limit) });
  if (params.before !== undefined) query.set("before", String(params.before));

  const response = await fetch(`/api/market/candles?${query}`, { signal, cache: "no-store" });
  if (response.status === 401) {
    // A real page load on purpose: /session/expired is a route that clears the cookies, not a page of the app.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/session/expired");
    throw new LoadError(401);
  }
  if (!response.ok) throw new LoadError(response.status);
  return candlesResponseSchema.parse(await response.json());
}

const toBar = (candle: Candle) => ({ time: candle.time as UTCTimestamp, open: candle.open, high: candle.high, low: candle.low, close: candle.close });

function errorText(error: unknown): string {
  if (error instanceof LoadError && error.status === 429) return "Too many requests. Wait a moment and try again.";
  return "Market data isn't available right now. Try again in a moment.";
}

export function PriceChart({ symbols }: { symbols: MarketSymbol[] }) {
  const [symbol, setSymbol] = useState(symbols[0]?.id ?? "");
  const [timeframe, setTimeframe] = useState<Timeframe>("1d");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [summary, setSummary] = useState<{ price: number; percent: number } | null>(null);
  const [legend, setLegend] = useState<Candle | null>(null);
  const [latest, setLatest] = useState<Candle | null>(null);
  const [stale, setStale] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [refreshFailing, setRefreshFailing] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const candlesRef = useRef<Candle[]>([]);
  const olderRef = useRef({ loading: false, exhausted: false });
  /** Which symbol and timeframe are shown now, so a slow answer for an earlier choice is ignored. */
  const currentRef = useRef({ symbol, timeframe, epoch: 0 });

  const symbolName = symbols.find((s) => s.id === symbol)?.name ?? symbol;

  const loadOlder = useCallback(async () => {
    const { symbol: sym, timeframe: tf, epoch } = currentRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    const held = candlesRef.current;
    if (!chart || !series || held.length === 0 || olderRef.current.loading || olderRef.current.exhausted) return;

    olderRef.current.loading = true;
    try {
      const result = await loadCandles({ symbol: sym, timeframe: tf, limit: OLDER_PAGE_CANDLES, before: held[0]!.time });
      if (currentRef.current.epoch !== epoch) return; // the user changed symbol or timeframe meanwhile
      if (result.candles.length === 0) {
        olderRef.current.exhausted = true;
        return;
      }
      const range = chart.timeScale().getVisibleLogicalRange();
      const merged = mergeCandles(candlesRef.current, result.candles);
      const added = merged.length - candlesRef.current.length;
      candlesRef.current = merged;
      series.setData(merged.map(toBar));
      // Adding candles on the left shifts every position: keep the view where the user was.
      if (range && added > 0) chart.timeScale().setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
    } catch {
      // Older history failing is not worth interrupting the chart for; scrolling again tries again.
    } finally {
      olderRef.current.loading = false;
    }
  }, []);

  // ---- create the chart once ----
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const colors = readChartColors();
    const fontFamily = getComputedStyle(document.body).fontFamily;
    const chart = createChart(container, { ...chartOptions(colors, fontFamily), autoSize: true, timeScale: { borderColor: colors.border, rightOffset: 4 } });
    const series = chart.addSeries(CandlestickSeries, candleOptions(colors));
    chartRef.current = chart;
    seriesRef.current = series;

    chart.subscribeCrosshairMove((param) => {
      const data = param.seriesData.get(series);
      if (data && "open" in data && typeof param.time === "number") {
        setLegend({ time: param.time, open: data.open, high: data.high, low: data.low, close: data.close });
      } else {
        setLegend(null);
      }
    });

    // Scrolling near the left edge loads older candles.
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (range && range.from < LOAD_OLDER_WHEN_WITHIN) void loadOlder();
    });

    // Follow theme changes: when <html data-theme> changes, the chart takes the new colours.
    const observer = new MutationObserver(() => {
      const next = readChartColors();
      chart.applyOptions(chartOptions(next, fontFamily));
      series.applyOptions(candleOptions(next));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [loadOlder]);

  // ---- load the candles for the chosen symbol and timeframe ----
  useEffect(() => {
    if (!symbol) return;
    const epoch = currentRef.current.epoch + 1;
    currentRef.current = { symbol, timeframe, epoch };
    candlesRef.current = [];
    olderRef.current = { loading: false, exhausted: false };
    const controller = new AbortController();

    // Resetting the display when the choice changes is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus("loading");
    setSummary(null);
    setLegend(null);
    setLatest(null);

    loadCandles({ symbol, timeframe, limit: INITIAL_CANDLES[timeframe] }, controller.signal)
      .then((result) => {
        if (currentRef.current.epoch !== epoch) return;
        const chart = chartRef.current;
        const series = seriesRef.current;
        if (!chart || !series) return;

        candlesRef.current = result.candles;
        chart.applyOptions({ timeScale: { timeVisible: timeframe !== "1d" && timeframe !== "1w", secondsVisible: false } });
        series.setData(result.candles.map(toBar));
        const total = result.candles.length;
        chart.timeScale().setVisibleLogicalRange({ from: Math.max(total - SHOW_ON_OPEN, 0), to: total + 4 });

        setSummary(changeFromPrevious(result.candles));
        setLatest(result.candles.at(-1) ?? null);
        setStale(result.stale);
        setUpdatedAt(result.fetchedAt);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || currentRef.current.epoch !== epoch) return;
        setMessage(errorText(error));
        setStatus("error");
      });

    return () => controller.abort();
  }, [symbol, timeframe, attempt]);

  // ---- keep the chart current ----
  // Refreshes run on the candle clock: on a regular schedule (15 s for 1-minute candles, up to 60 s for longer ones) and
  // again just after each new candle opens. The server answers from its Redis cache, so this costs the data providers
  // very little: one call per candle period, shared by everyone looking at the same chart.
  useEffect(() => {
    if (status !== "ready") return;
    let timer: number | undefined;
    let stopped = false;
    let running = false;

    async function refresh() {
      if (running || document.hidden) return;
      running = true;
      const { symbol: sym, timeframe: tf, epoch } = currentRef.current;
      try {
        const result = await loadCandles({ symbol: sym, timeframe: tf, limit: 3 });
        const series = seriesRef.current;
        if (currentRef.current.epoch !== epoch || !series || result.candles.length === 0) return;

        for (const candle of candlesToApply(candlesRef.current, result.candles)) series.update(toBar(candle));
        candlesRef.current = mergeCandles(candlesRef.current, result.candles);
        setSummary(changeFromPrevious(candlesRef.current));
        setLatest(candlesRef.current.at(-1) ?? null);
        setStale(result.stale);
        setUpdatedAt(result.fetchedAt);
        setRefreshFailing(false);
      } catch {
        // The last candles stay on screen and the next refresh tries again; after a failure the footer says so.
        setRefreshFailing(true);
      } finally {
        running = false;
      }
    }

    function schedule() {
      if (stopped) return;
      timer = window.setTimeout(async () => {
        await refresh();
        schedule();
      }, nextRefreshDelayMs(timeframe, Date.now()));
    }

    // Coming back to a tab that was in the background: catch up at once instead of waiting.
    function onVisible() {
      if (document.hidden || stopped) return;
      window.clearTimeout(timer);
      void refresh().then(schedule);
    }

    document.addEventListener("visibilitychange", onVisible);
    schedule();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status, symbol, timeframe]);

  const shown = legend ?? latest;
  const up = summary ? summary.percent >= 0 : true;

  return (
    <section className={styles.wrap} aria-label="Price chart">
      <div className={styles.toolbar}>
        <div className={styles.segment} role="radiogroup" aria-label="Market">
          {symbols.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={symbol === s.id} className={styles.option} onClick={() => setSymbol(s.id)}>
              {s.id}
            </button>
          ))}
        </div>
        <div className={styles.segment} role="radiogroup" aria-label="Timeframe">
          {TIMEFRAMES.map((tf) => (
            <button key={tf} type="button" role="radio" aria-checked={timeframe === tf} className={styles.option} onClick={() => setTimeframe(tf)}>
              {tf}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.summary}>
        <div>
          <h2 className={styles.name}>{symbolName}</h2>
          <p className={styles.meta}>
            {symbol} · {timeframe} · UTC
          </p>
        </div>
        {summary ? (
          <div className={styles.price}>
            <span className={styles.last}>{price.format(summary.price)}</span>
            <span className={up ? styles.up : styles.down}>
              {up ? "+" : ""}
              {summary.percent.toFixed(2)}%
            </span>
          </div>
        ) : null}
        {shown && status === "ready" ? (
          <p className={styles.legend} aria-live="off">
            <span>O {price.format(shown.open)}</span>
            <span>H {price.format(shown.high)}</span>
            <span>L {price.format(shown.low)}</span>
            <span>C {price.format(shown.close)}</span>
          </p>
        ) : null}
      </div>

      <div className={styles.stage}>
        <div ref={containerRef} className={styles.canvas} />
        {status === "loading" ? <div className={styles.overlay}>Loading candles…</div> : null}
        {status === "error" ? (
          <div className={styles.overlay} role="alert">
            <p>{message}</p>
            <button type="button" className="button buttonQuiet buttonSmall" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </div>
        ) : null}
      </div>

      <p className={styles.footnote}>
        {stale ? <span className={styles.warn}>Showing saved prices: the data provider is not responding. </span> : null}
        {refreshFailing && !stale ? <span className={styles.warn}>Couldn&apos;t refresh just now; showing the last prices. </span> : null}
        {updatedAt ? `Updated ${new Date(updatedAt * 1000).toISOString().slice(11, 19)} UTC. ` : ""}
        Candles follow each data provider&apos;s own session times.
      </p>
      <p className={styles.credit}>
        <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">
          TradingView Lightweight Charts™
        </a>{" "}
        Copyright © 2025 TradingView, Inc.
      </p>
    </section>
  );
}
