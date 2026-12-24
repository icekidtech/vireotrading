"use client";

import { LineSeries, type IChartApi, type ISeriesApi, type LineStyle, type UTCTimestamp } from "lightweight-charts";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { LINE_STYLE_CODE } from "@/lib/drawings";
import { createIndicator, deleteIndicator, IndicatorsError, listIndicators, updateIndicator } from "@/lib/indicators-client";
import { INDICATOR_COLORS, MAX_INDICATORS, movingAverage, type Indicator, type IndicatorStyle, type MaParams, type PricePoint } from "@/lib/indicators";

/** Style changes are sent once the person pauses, so dragging through colours is one save, not hundreds. */
const SAVE_AFTER_MS = 350;

interface Options {
  chartRef: RefObject<IChartApi | null>;
  /** The candles on the chart, oldest first. The lines are worked out from these. */
  candlesRef: RefObject<PricePoint[]>;
}

export interface Changes {
  params?: MaParams;
  style?: Partial<IndicatorStyle>;
  visible?: boolean;
}

/** What the side panel needs to show and change the indicators. */
export interface IndicatorsApi {
  items: Indicator[];
  add: () => void;
  change: (id: string, changes: Changes) => void;
  remove: (id: string) => void;
}

/**
 * The indicators on the chart. Their settings are loaded from the account and saved back as they change (shown at
 * once, saved after a short pause, put back with a message if saving fails); the lines are worked out from the candles
 * in the browser and drawn as line series on the chart. `refresh` is called whenever the candles change.
 */
export function useIndicators({ chartRef, candlesRef }: Options) {
  const [items, setItems] = useState<Indicator[]>([]);
  const [error, setError] = useState<string | null>(null);
  const itemsRef = useRef<Indicator[]>([]);
  /** What the server has for each, to go back to if saving a change fails. */
  const saved = useRef(new Map<string, Indicator>());
  const pending = useRef(new Map<string, { changes: Changes; timer: ReturnType<typeof setTimeout> }>());
  const lines = useRef(new Map<string, ISeriesApi<"Line">>());
  const lastChart = useRef<IChartApi | null>(null);
  const frame = useRef<number | undefined>(undefined);

  /** Brings the lines on the chart in step with the settings and the candles. */
  const draw = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (lastChart.current !== chart) {
      lines.current.clear(); // a new chart has none of the old lines
      lastChart.current = chart;
    }
    const wanted = itemsRef.current;
    for (const [id, line] of lines.current) {
      if (wanted.some((indicator) => indicator.id === id && indicator.visible)) continue;
      chart.removeSeries(line);
      lines.current.delete(id);
    }
    for (const indicator of wanted) {
      if (!indicator.visible) continue;
      let line = lines.current.get(indicator.id);
      if (!line) {
        line = chart.addSeries(LineSeries, { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });
        lines.current.set(indicator.id, line);
      }
      line.applyOptions({ color: indicator.style.color, lineWidth: indicator.style.width as 1 | 2 | 3 | 4, lineStyle: LINE_STYLE_CODE[indicator.style.line] as LineStyle });
      line.setData(movingAverage(candlesRef.current, indicator.params).map((point) => ({ time: point.time as UTCTimestamp, value: point.value })));
    }
  }, [chartRef, candlesRef]);

  /** Redraws the lines before the next frame (several changes in one go cost one redraw). */
  const refresh = useCallback(() => {
    if (frame.current !== undefined) return;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = undefined;
      draw();
    });
  }, [draw]);

  useEffect(() => {
    itemsRef.current = items;
    draw();
  }, [items, draw]);

  // ---- load the account's indicators ----
  useEffect(() => {
    const controller = new AbortController();
    listIndicators(controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        for (const indicator of list) saved.current.set(indicator.id, indicator);
        setItems(list);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted && (failure instanceof IndicatorsError || failure instanceof Error)) setError("Couldn't load your indicators. Refresh to try again.");
      });
    const timers = pending.current;
    return () => {
      controller.abort();
      for (const { timer } of timers.values()) clearTimeout(timer);
      if (frame.current !== undefined) window.cancelAnimationFrame(frame.current);
    };
  }, []);

  /** Puts an indicator back as the server has it (a change could not be saved). */
  const restore = useCallback((id: string) => {
    const was = saved.current.get(id);
    setItems((current) => {
      if (!was) return current.filter((item) => item.id !== id); // it never reached the server
      return current.some((item) => item.id === id) ? current.map((item) => (item.id === id ? was : item)) : [...current, was];
    });
  }, []);

  const flush = useCallback(
    (id: string) => {
      const waiting = pending.current.get(id);
      if (!waiting) return;
      clearTimeout(waiting.timer);
      pending.current.delete(id);
      updateIndicator(id, waiting.changes)
        .then((done) => saved.current.set(id, done))
        .catch(() => {
          restore(id);
          setError("Couldn't save that change. Try again.");
        });
    },
    [restore],
  );

  const add = useCallback(() => {
    if (itemsRef.current.length >= MAX_INDICATORS) {
      setError(`You can have up to ${MAX_INDICATORS} indicators. Remove some to add more.`);
      return;
    }
    const indicator: Indicator = {
      id: crypto.randomUUID(),
      kind: "moving-average",
      params: { type: "sma", period: 20, source: "close" },
      style: { color: INDICATOR_COLORS[itemsRef.current.length % INDICATOR_COLORS.length]!, width: 2, line: "solid" },
      visible: true,
    };
    setItems((current) => [...current, indicator]);
    createIndicator(indicator)
      .then((done) => saved.current.set(done.id, done))
      .catch((failure: unknown) => {
        setItems((current) => current.filter((item) => item.id !== indicator.id));
        setError(failure instanceof IndicatorsError && failure.status === 409 ? failure.message : "Couldn't save that indicator. Try again.");
      });
  }, []);

  const change = useCallback(
    (id: string, changes: Changes) => {
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, params: changes.params ?? item.params, style: { ...item.style, ...changes.style }, visible: changes.visible ?? item.visible } : item)),
      );
      const waiting = pending.current.get(id);
      if (waiting) clearTimeout(waiting.timer);
      const merged: Changes = { ...waiting?.changes, ...changes, style: { ...waiting?.changes.style, ...changes.style } };
      pending.current.set(id, { changes: merged, timer: setTimeout(() => flush(id), SAVE_AFTER_MS) });
    },
    [flush],
  );

  const remove = useCallback((id: string) => {
    const waiting = pending.current.get(id);
    if (waiting) clearTimeout(waiting.timer);
    pending.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
    deleteIndicator(id)
      .then(() => saved.current.delete(id))
      .catch(() => {
        restore(id);
        setError("Couldn't remove that indicator. Try again.");
      });
  }, [restore]);

  const api = useMemo<IndicatorsApi>(() => ({ items, add, change, remove }), [items, add, change, remove]);
  return { api, refresh, error, clearError: () => setError(null) };
}
