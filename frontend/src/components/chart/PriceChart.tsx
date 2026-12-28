"use client";

import { chartPriceFormat, formatPrice, setPriceDecimals } from "@/lib/precision";
import {
  CandlestickSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  candlesResponseSchema,
  changeFromPrevious,
  INITIAL_CANDLES,
  candlesToApply,
  applyTick,
  mergeCandles,
  nextRefreshDelayMs,
  OLDER_PAGE_CANDLES,
  PERIOD_SECONDS,
  periodStartSeconds,
  tickSchema,
  TIMEFRAMES,
  closedText,
  type Candle,
  type CandlesResponse,
  type MarketState,
  type MarketSymbol,
  type Timeframe,
} from "@/lib/market";
import { candleOptions, chartOptions, readChartColors } from "./chart-theme";
import { SidePanel, ToolRail, type PanelTab } from "./DrawingTools";
import { AiHelper } from "./AiHelper";
import { ToolFeedback } from "./ToolFeedback";
import type { DrawingStyle } from "@/lib/drawings";
import { useDrawings, type Tool } from "./useDrawings";
import { useIndicators } from "./useIndicators";
import { usePatterns } from "./usePatterns";
import { MarketPicker } from "./MarketPicker";
import { useToolPrefs } from "./useToolPrefs";
import type { ToolPrefs } from "@/lib/tool-groups";
import styles from "./PriceChart.module.css";

const LOAD_OLDER_WHEN_WITHIN = 30; // candles from the left edge
const SHOW_ON_OPEN = 120;
/** While a live price has arrived this recently, the live stream is trusted for the candle being formed. */
const LIVE_TICK_WINDOW_MS = 5000;
/** The header and legend follow live prices at most this often; the chart itself updates on every price. */
const READOUT_MS = 250;
const NO_LIVE_TEXT = "Live updates are not available for this market on our current data plan. Prices refresh about once a minute, so they can be slightly behind.";
/** How many times a chart tries again by itself when the data provider is out of calls for the minute. */
const AUTO_RETRIES = 3;

const price = { format: formatPrice }; // always with the decimals of the market on screen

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

/** What to do next, shown over the chart while a drawing tool is picked. */
function toolHint(tool: Tool, stay: boolean): string | null {
  const end = stay ? " Esc to stop." : " Esc to cancel.";
  switch (tool) {
    case "cursor":
      return null;
    case "horizontal-line":
      return stay ? "Click the chart to place lines. Esc to stop." : "Click the chart to place a line. Esc to cancel.";
    case "vertical-line":
      return (stay ? "Click the chart to place vertical lines." : "Click the chart to place a vertical line.") + end;
    case "ray":
      return "Click where the ray starts, then click a point it passes through." + end;
    case "extended-line":
      return "Click two points; the line continues past both." + end;
    case "curve":
      return "Click where the curve starts, where it ends, then a point it passes through." + end;
    case "eraser":
      return "Click a drawing to delete it, or drag across several. Esc to stop.";
    case "zoom":
      return "Drag a box over the part of the chart to zoom into (or click one corner, then the opposite corner). Esc to cancel.";
    case "long-position":
      return "Click the entry, then where the stop goes (below it). The target is set at twice the risk." + end;
    case "short-position":
      return "Click the entry, then where the stop goes (above it). The target is set at twice the risk." + end;
    case "fib-channel":
      return "Click A and B for the direction, then C to set how wide the channel is." + end;
    case "fib-fan":
      return "Click where the fan starts, then a point that sets its size." + end;
    case "fib-time-zones":
      return "Click two points: the gap between them is one unit; the lines follow the Fibonacci numbers." + end;
    case "fib-circles":
      return "Click two points: the circles are drawn around the middle between them." + end;
    case "fib-spiral":
      return "Click the centre, then a point the spiral passes through." + end;
    case "fib-extension":
      return "Click A and B (the move), then C (where it pulled back to): the targets are drawn from C." + end;
    case "fvg":
      return "Click one edge of the gap, then the other." + end;
    case "breaker-block":
      return "Click one corner of the block, then the opposite corner." + end;
    case "rectangle":
      return "Click one corner, then the opposite corner." + end;
    case "fib-retracement":
      return "Click the start of the move, then its end: the levels are drawn between." + end;
    case "trend-line":
      return "Click the start of the line, then click where it ends." + end;
  }
}

const NARROW = "(max-width: 860px)";
const subscribeNarrow = (notify: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const isNarrow = () => window.matchMedia(NARROW).matches;

export function PriceChart({ symbols, initialSymbol, defaultStyle, savedColors, toolPrefs }: { symbols: MarketSymbol[]; initialSymbol?: string; defaultStyle: DrawingStyle; savedColors: string[]; toolPrefs: ToolPrefs }) {
  const [symbol, setSymbol] = useState(initialSymbol ?? symbols[0]?.id ?? "");
  // How many decimals this market's prices have (5 for EUR/USD, 3 for the yen pairs, 2 for gold and Bitcoin). Set before
  // anything below rounds or shows a price, and read by all of it.
  const decimals = symbols.find((s) => s.id === symbol)?.decimals ?? 2;
  setPriceDecimals(decimals);
  // The side panel starts open on a wide screen and closed on a phone, where it would sit under the chart. Once the user
  // opens or closes it themselves, that choice stands. (The server cannot know the width, so it renders the wide case.)
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
  const [managerChoice, setManagerOpen] = useState<boolean | null>(null);
  const managerOpen = managerChoice ?? !narrow;
  const [panelTab, setPanelTab] = useState<PanelTab>("manual");
  /** The chart fills the whole window: the most room for drawing. */
  const [focus, setFocus] = useState(false);
  const [timeframe, setTimeframe] = useState<Timeframe>("1d");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [summary, setSummary] = useState<{ price: number; percent: number } | null>(null);
  const [legend, setLegend] = useState<Candle | null>(null);
  const [latest, setLatest] = useState<Candle | null>(null);
  const [stale, setStale] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  /** Whether the market is trading, from the last answer for its candles. */
  const [market, setMarket] = useState<MarketState | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** Shown over the chart while it waits to try again by itself (the provider's calls for the minute were used up). */
  const [busyNote, setBusyNote] = useState("");
  const autoRetries = useRef(0);
  const [refreshFailing, setRefreshFailing] = useState(false);
  const [live, setLive] = useState(false);
  // True once the server has refused a live stream for this market (our data plan does not stream it).
  const [noLive, setNoLive] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const candlesRef = useRef<Candle[]>([]);
  const olderRef = useRef({ loading: false, exhausted: false });
  /** Which symbol and timeframe are shown now, so a slow answer for an earlier choice is ignored. */
  const currentRef = useRef({ symbol, timeframe, epoch: 0 });
  // Moving averages, RSI and the rest, worked out from the candles above: told whenever those change.
  const barSeconds = useCallback(() => PERIOD_SECONDS[currentRef.current.timeframe], []);
  const indicators = useIndicators({ chartRef, candlesRef, barSeconds });
  const { refresh: refreshIndicators } = indicators;
  /** When the last live price arrived. */
  const lastTickAtRef = useRef(0);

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
      refreshIndicators();
      // Adding candles on the left shifts every position: keep the view where the user was.
      if (range && added > 0) chart.timeScale().setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
    } catch {
      // Older history failing is not worth interrupting the chart for; scrolling again tries again.
    } finally {
      olderRef.current.loading = false;
    }
  }, [refreshIndicators]);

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

  // ---- drawings (needs the chart above to exist) ----
  // What a moment in time is turned into a position with: the candles on the chart, and how long one lasts.
  const getAxis = useCallback(() => ({ candles: candlesRef.current, barSeconds: PERIOD_SECONDS[currentRef.current.timeframe] }), []);
  const drawing = useDrawings({ symbol, chartRef, seriesRef, containerRef, getAxis, defaultStyle, savedColors });
  const rail = useToolPrefs(toolPrefs);
  // Pattern marking reads finished candles only: while the market trades, the newest one is still changing.
  const getFinished = useCallback(() => (market && !market.open ? candlesRef.current : candlesRef.current.slice(0, -1)), [market]);
  const patterns = usePatterns({ symbol, timeframe, seriesRef, getAxis, getFinished, drawings: drawing.items, place: drawing.place });
  const closed = closedText(market);
  const hint = toolHint(drawing.tool, drawing.stay);

  // The price axis, the crosshair and the last-price label show this market's decimals; lines drawn from the candles follow.
  useEffect(() => {
    seriesRef.current?.applyOptions({ priceFormat: chartPriceFormat() });
    refreshIndicators();
  }, [decimals, refreshIndicators]);
  // Steady functions, so the tool rail and the side panel are not drawn again on every pointer move.
  const { setTool } = drawing;
  const chooseTool = useCallback(
    (next: Tool) => {
      // The line's settings live in the side panel: open it beside the chart. On a phone it would open out of sight under
      // the chart, so there the button opens it.
      if (next !== "cursor") setPanelTab("manual");
      if (next !== "cursor" && !isNarrow()) setManagerOpen(true);
      setTool(next);
    },
    [setTool],
  );
  const toggleManager = useCallback(() => {
    const opening = !managerOpen;
    setManagerOpen(opening);
    // On a phone the panel opens under the chart, out of sight: bring it into view.
    if (opening && isNarrow()) {
      window.setTimeout(() => document.querySelector('aside[aria-label="Side panel"]')?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
    }
  }, [managerOpen]);

  const openAiMode = useCallback(() => {
    setPanelTab("ai");
    setManagerOpen(true);
    // On a phone the panel is under the chart: scroll to its tabs once it has been laid out.
    if (isNarrow()) window.setTimeout(() => document.querySelector('aside[aria-label="Side panel"]')?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
  }, []);

  // A new market or timeframe starts at the normal view, whatever the last one was zoomed to.
  const { resetZoom } = drawing;
  useEffect(() => {
    resetZoom();
  }, [symbol, timeframe, resetZoom]);

  // Full view covers the page, so the page behind must not scroll; Esc leaves it once there is nothing else for Esc to cancel.
  useEffect(() => {
    if (!focus) return;
    const scrolling = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && drawing.tool === "cursor" && !drawing.selected) setFocus(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = scrolling;
      document.removeEventListener("keydown", onKey);
    };
  }, [focus, drawing.tool, drawing.selected]);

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
    setBusyNote("");
    setSummary(null);
    setLegend(null);
    setLatest(null);

    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    loadCandles({ symbol, timeframe, limit: INITIAL_CANDLES[timeframe] }, controller.signal)
      .then((result) => {
        if (currentRef.current.epoch !== epoch) return;
        const chart = chartRef.current;
        const series = seriesRef.current;
        if (!chart || !series) return;

        candlesRef.current = result.candles;
        chart.applyOptions({ timeScale: { timeVisible: timeframe !== "1d" && timeframe !== "1w", secondsVisible: false } });
        series.setData(result.candles.map(toBar));
        refreshIndicators();
        const total = result.candles.length;
        chart.timeScale().setVisibleLogicalRange({ from: Math.max(total - SHOW_ON_OPEN, 0), to: total + 4 });

        setSummary(changeFromPrevious(result.candles));
        setLatest(result.candles.at(-1) ?? null);
        setStale(result.stale);
        setUpdatedAt(result.fetchedAt);
        setMarket(result.market ?? null);
        autoRetries.current = 0;
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || currentRef.current.epoch !== epoch) return;
        if (error instanceof LoadError && error.status === 503 && autoRetries.current < AUTO_RETRIES) {
          // The data provider's calls for this minute are used up. They come back with the next minute, so wait for it
          // (with a little spread, so several charts do not all ask at the same instant) and try again by ourselves.
          autoRetries.current++;
          setBusyNote("Market data is busy for a moment. Trying again shortly…");
          const untilNextMinute = 60_000 - (Date.now() % 60_000);
          retryTimer = setTimeout(() => setAttempt((n) => n + 1), Math.min(untilNextMinute + 800 + Math.random() * 2500, 62_000));
          return;
        }
        setMessage(errorText(error));
        setStatus("error");
      });

    return () => {
      controller.abort();
      clearTimeout(retryTimer);
    };
  }, [symbol, timeframe, attempt, refreshIndicators]);

  // ---- live prices ----
  // One stream per market, through the app's server. Each price moves the candle being formed straight away.
  useEffect(() => {
    if (!symbol) return;
    const source = new EventSource(`/api/market/stream?symbol=${encodeURIComponent(symbol)}`);
    let readout: number | undefined;

    function showReadout() {
      readout = undefined;
      setSummary(changeFromPrevious(candlesRef.current));
      setLatest(candlesRef.current.at(-1) ?? null);
    }

    source.addEventListener("tick", (event) => {
      let tick;
      try {
        tick = tickSchema.safeParse(JSON.parse((event as MessageEvent<string>).data));
      } catch {
        return;
      }
      const series = seriesRef.current;
      if (!tick.success || !series) return;

      const applied = applyTick(candlesRef.current, tick.data, currentRef.current.timeframe);
      if (!applied) return; // no candles yet (still loading), or a price older than the newest candle
      candlesRef.current = applied.candles;
      lastTickAtRef.current = Date.now();
      series.update(toBar(applied.candle));
      refreshIndicators();
      readout ??= window.setTimeout(showReadout, READOUT_MS);
    });
    source.addEventListener("status", (event) => {
      try {
        setLive((JSON.parse((event as MessageEvent<string>).data) as { live?: boolean }).live === true);
      } catch {
        setLive(false);
      }
    });
    // A refused stream (not available, too many open) stays closed; a dropped connection reconnects by itself.
    source.onerror = () => {
      setLive(false);
      // A closed source will not retry: the server said no, so tell the user why prices are not live.
      if (source.readyState === EventSource.CLOSED) setNoLive(true);
    };
    source.addEventListener("status", () => setNoLive(false));

    return () => {
      source.close();
      window.clearTimeout(readout);
      // Resetting the indicator when the stream is replaced is the point of this cleanup.
      setLive(false);
      setNoLive(false);
    };
  }, [symbol, refreshIndicators]);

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

        // While live prices are flowing they own the candle being formed; the refresh then only supplies finished candles.
        const streaming = Date.now() - lastTickAtRef.current < LIVE_TICK_WINDOW_MS;
        const usable = streaming ? result.candles.filter((c) => c.time < periodStartSeconds(tf, Date.now() / 1000)) : result.candles;

        const held = candlesRef.current;
        const newest = held.at(-1)?.time ?? 0;
        // A finished candle's true open, high, low and close replace the ones built from live prices.
        const corrected = usable.some((c) => {
          const mine = held.find((h) => h.time === c.time);
          return mine !== undefined && c.time < newest && (mine.open !== c.open || mine.high !== c.high || mine.low !== c.low || mine.close !== c.close);
        });
        const merged = mergeCandles(held, usable);
        if (corrected) series.setData(merged.map(toBar));
        else for (const candle of candlesToApply(held, usable)) series.update(toBar(candle));
        candlesRef.current = merged;
        refreshIndicators();
        setSummary(changeFromPrevious(candlesRef.current));
        setLatest(candlesRef.current.at(-1) ?? null);
        setStale(result.stale);
        setUpdatedAt(result.fetchedAt);
        setMarket(result.market ?? null);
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
  }, [status, symbol, timeframe, refreshIndicators]);

  const shown = legend ?? latest;
  const up = summary ? summary.percent >= 0 : true;

  return (
    <section className={styles.wrap} aria-label="Price chart" data-wide data-focus={focus}>
      <div className={styles.toolbar}>
        <MarketPicker
          symbols={symbols}
          value={symbol}
          onChange={(id) => {
            autoRetries.current = 0;
            setSymbol(id);
          }}
        />
        <div className={styles.right}>
          <div className={styles.segment} role="radiogroup" aria-label="Timeframe">
            {TIMEFRAMES.map((tf) => (
              <button key={tf} type="button" role="radio" aria-checked={timeframe === tf} className={styles.option} onClick={() => {
                autoRetries.current = 0;
                setTimeframe(tf);
              }}
              >
                {tf}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.focusButton}
            aria-pressed={focus}
            aria-label={focus ? "Leave full view" : "Full view"}
            title={focus ? "Leave full view (Esc)" : "Full view: the chart fills the whole screen"}
            onClick={() => setFocus((on) => !on)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {focus ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
            </svg>
          </button>
        </div>
      </div>

      <div className={styles.summary}>
        <div>
          <h2 className={styles.name}>{symbolName}</h2>
          <p className={styles.meta}>
            {symbol} · {timeframe} · UTC{" "}
            <span
              className={closed ? styles.liveOff : live ? styles.liveOn : styles.liveOff}
              title={closed ?? (live ? "Prices are streaming live" : noLive ? NO_LIVE_TEXT : "Prices refresh every few seconds")}
            >
              <span className={styles.dot} aria-hidden="true" />
              {closed ? closed.split(" · ")[0] : live ? "Live" : "Delayed"}
            </span>
          </p>
          {noLive && !closed && !live ? (
            <p className={styles.notice} role="note">
              {NO_LIVE_TEXT}
            </p>
          ) : null}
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
        <ToolRail
          tool={drawing.tool}
          prefs={rail.prefs}
          onPrefs={rail.change}
          onTool={chooseTool}
          managerOpen={managerOpen}
          onToggleManager={toggleManager}
          canUndo={drawing.canUndo}
          canRedo={drawing.canRedo}
          onUndo={drawing.undo}
          onRedo={drawing.redo}
          zoomed={drawing.zoomed}
          onResetZoom={drawing.resetZoom}
        />
        <div className={styles.plot}>
          <div ref={containerRef} className={styles.canvas} />
          {hint ? <p className={styles.hint}>{hint}</p> : null}
          {status === "loading" ? <div className={styles.overlay}>{busyNote || "Loading candles…"}</div> : null}
          {status === "error" ? (
            <div className={styles.overlay} role="alert">
              <p>{message}</p>
              <button type="button" className="button buttonQuiet buttonSmall" onClick={() => {
                  autoRetries.current = 0;
                  setAttempt((n) => n + 1);
                }}
              >
                Try again
              </button>
            </div>
          ) : null}
        </div>
        {managerOpen ? (
          <SidePanel
            indicators={indicators.api}
            patterns={patterns}
            tab={panelTab}
            onTab={setPanelTab}
            items={drawing.items}
            selected={drawing.selected}
            tool={drawing.tool}
            stay={drawing.stay}
            onToggleStay={drawing.toggleStay}
            defaultStyle={drawing.defaultStyle}
            palette={drawing.palette}
            onRestyle={drawing.restyle}
            onChangeDefault={drawing.changeDefault}
            onChangeLevels={drawing.setSelectedLevels}
            onChangeExtendRight={drawing.setSelectedExtendRight}
            onChangeBias={drawing.setSelectedBias}
            onChangeClockwise={drawing.setSelectedClockwise}
            onChangePosition={drawing.setSelectedPosition}
            onDeleteSelected={drawing.removeSelected}
            onSelect={drawing.select}
            onDelete={drawing.removeMany}
          />
        ) : null}
      </div>

      {focus ? null : <AiHelper onAccept={openAiMode} />}
      <ToolFeedback busy={focus || drawing.tool !== "cursor"} />

      <p className={styles.footnote}>
        {stale ? <span className={styles.warn}>Showing saved prices: the data provider is not responding. </span> : null}
        {rail.error ? (
          <span className={styles.warn} role="alert">
            {rail.error}{" "}
            <button type="button" className={styles.dismiss} onClick={rail.clearError}>
              Dismiss
            </button>{" "}
          </span>
        ) : null}
        {indicators.error ? (
          <span className={styles.warn} role="alert">
            {indicators.error}{" "}
            <button type="button" className={styles.dismiss} onClick={indicators.clearError}>
              Dismiss
            </button>{" "}
          </span>
        ) : null}
        {drawing.error ? (
          <span className={styles.warn} role="alert">
            {drawing.error}{" "}
            <button type="button" className={styles.dismiss} onClick={drawing.clearError}>
              Dismiss
            </button>{" "}
          </span>
        ) : null}
        {refreshFailing && !stale ? <span className={styles.warn}>Couldn&apos;t refresh just now; showing the last prices. </span> : null}
        {updatedAt ? `Updated ${new Date(updatedAt * 1000).toISOString().slice(11, 19)} UTC. ` : ""}
        Candles follow each data provider&apos;s own session times.
      </p>
     {/*<p className={styles.credit}>
        <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">
          TradingView Lightweight Charts™
        </a>{" "}
        Copyright © 2025 TradingView, Inc.
      </p>*/}
    </section>
  );
}
