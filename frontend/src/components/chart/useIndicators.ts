"use client";

import type { IChartApi } from "lightweight-charts";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createIndicator, deleteIndicator, IndicatorsError, listIndicators, updateIndicator } from "@/lib/indicators-client";
import { defaultIndicator, hasVolume, MAX_INDICATORS, OWN_PANE, type Indicator, type IndicatorKind, type IndicatorStyle, type PricePoint } from "@/lib/indicators";
import { noteToolUse } from "@/lib/feedback-prompt";
import { createHandle, type Handle } from "./indicator-lines";

/** Style changes are sent once the person pauses, so dragging through colours is one save, not hundreds. */
const SAVE_AFTER_MS = 350;
/** How tall the price chart is next to each pane below it (the price chart is this many times as tall). The person can drag the dividers. */
const MAIN_PANE_SHARE = 4;

interface Options {
  chartRef: RefObject<IChartApi | null>;
  /** The candles on the chart, oldest first. The lines are worked out from these. */
  candlesRef: RefObject<PricePoint[]>;
  /** How long one candle lasts on the timeframe shown. */
  barSeconds: () => number;
}

export interface Changes {
  params?: Indicator["params"];
  style?: Partial<IndicatorStyle>;
  visible?: boolean;
}

/** What the side panel needs to show and change the indicators. */
export interface IndicatorsApi {
  items: Indicator[];
  /** Words for an indicator that cannot show anything right now (no volume on this market), by id. */
  notices: Record<string, string>;
  add: (kind: IndicatorKind) => void;
  change: (id: string, changes: Changes) => void;
  remove: (id: string) => void;
}

/** Why an indicator shows nothing, if it can't: the market reports no volume, or the period is shorter than a candle. */
function noticeFor(indicator: Indicator, candles: readonly PricePoint[], barSeconds: number): string | undefined {
  if ((indicator.kind === "volume" || indicator.kind === "vwap") && candles.length > 0 && !hasVolume(candles)) return "This market doesn't report volume, so there is nothing to show.";
  if (indicator.kind === "vwap") {
    const span = { day: 86_400, week: 604_800, month: 2_592_000 }[indicator.params.anchor];
    if (barSeconds >= span) return "Candles on this timeframe are as long as that period, so VWAP restarts every candle. Pick a longer period or a shorter timeframe.";
  }
  return undefined;
}

/**
 * The indicators on the chart. Their settings are loaded from the account and saved back as they change (shown at
 * once, saved after a short pause, put back with a message if saving fails); the lines are worked out from the candles
 * in the browser and drawn on the chart: on the price chart, or in panes of their own below it. `refresh` is called
 * whenever the candles change.
 */
export function useIndicators({ chartRef, candlesRef, barSeconds }: Options) {
  const [items, setItems] = useState<Indicator[]>([]);
  const [notices, setNotices] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const itemsRef = useRef<Indicator[]>([]);
  /** What the server has for each, to go back to if saving a change fails. */
  const saved = useRef(new Map<string, Indicator>());
  const pending = useRef(new Map<string, { changes: Changes; timer: ReturnType<typeof setTimeout> }>());
  const handles = useRef(new Map<string, Handle>());
  const lastChart = useRef<IChartApi | null>(null);
  const layoutKey = useRef("");
  const noticeKey = useRef("{}");
  const frame = useRef<number | undefined>(undefined);

  /** Brings the lines on the chart in step with the settings and the candles. */
  const draw = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (lastChart.current !== chart) {
      handles.current.clear(); // a new chart has none of the old lines
      layoutKey.current = "";
      lastChart.current = chart;
    }
    const wanted = itemsRef.current.filter((indicator) => indicator.visible);
    const candles = candlesRef.current;

    for (const [id, handle] of handles.current) {
      if (wanted.some((indicator) => indicator.id === id)) continue;
      for (const series of handle.series) chart.removeSeries(series);
      handles.current.delete(id);
    }

    // The indicators with a pane of their own go one under another, in the order they were added.
    const inPanes = wanted.filter((indicator) => OWN_PANE[indicator.kind]);
    const paneOf = (indicator: Indicator) => (OWN_PANE[indicator.kind] ? 1 + inPanes.findIndex((other) => other.id === indicator.id) : 0);

    for (const indicator of wanted) {
      let handle = handles.current.get(indicator.id);
      if (!handle) {
        // One with a pane of its own always starts a new pane (at the end), never joins one that is there already.
        handle = createHandle(chart, indicator, OWN_PANE[indicator.kind] ? chart.panes().length : 0);
        handles.current.set(indicator.id, handle);
      }
      handle.apply(indicator, candles);
      if (OWN_PANE[indicator.kind]) {
        // Then the panes are put in order, one under another, in the order the indicators were added.
        const pane = handle.series[0]!.getPane();
        const want = Math.min(paneOf(indicator), chart.panes().length - 1);
        if (pane.paneIndex() !== want) pane.moveTo(want);
      }
    }

    // A pane with nothing left in it goes away, and the panes share the height when they change.
    const panes = chart.panes();
    for (let index = panes.length - 1; index > 0; index--) if (panes[index]!.getSeries().length === 0) chart.removePane(index);
    const key = inPanes.map((indicator) => indicator.id).join(",");
    if (key !== layoutKey.current) {
      layoutKey.current = key;
      const now = chart.panes();
      now[0]?.setStretchFactor(MAIN_PANE_SHARE);
      for (const pane of now.slice(1)) pane.setStretchFactor(1);
    }

    const words: Record<string, string> = {};
    for (const indicator of wanted) {
      const notice = noticeFor(indicator, candles, barSeconds());
      if (notice) words[indicator.id] = notice;
    }
    const next = JSON.stringify(words);
    if (next !== noticeKey.current) {
      noticeKey.current = next;
      setNotices(words);
    }
  }, [chartRef, candlesRef, barSeconds]);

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

  const add = useCallback((kind: IndicatorKind) => {
    if (itemsRef.current.length >= MAX_INDICATORS) {
      setError(`You can have up to ${MAX_INDICATORS} indicators. Remove some to add more.`);
      return;
    }
    const indicator: Indicator = { id: crypto.randomUUID(), ...defaultIndicator(kind, itemsRef.current.length) };
    setItems((current) => [...current, indicator]);
    createIndicator(indicator)
      .then((done) => {
        saved.current.set(done.id, done);
        noteToolUse(`indicator:${kind}`);
      })
      .catch((failure: unknown) => {
        setItems((current) => current.filter((item) => item.id !== indicator.id));
        setError(failure instanceof IndicatorsError && failure.status === 409 ? failure.message : "Couldn't save that indicator. Try again.");
      });
  }, []);

  const change = useCallback(
    (id: string, changes: Changes) => {
      setItems((current) =>
        current.map((item) => (item.id === id ? ({ ...item, params: changes.params ?? item.params, style: { ...item.style, ...changes.style }, visible: changes.visible ?? item.visible } as Indicator) : item)),
      );
      const waiting = pending.current.get(id);
      if (waiting) clearTimeout(waiting.timer);
      const merged: Changes = { ...waiting?.changes, ...changes, style: { ...waiting?.changes.style, ...changes.style } };
      pending.current.set(id, { changes: merged, timer: setTimeout(() => flush(id), SAVE_AFTER_MS) });
    },
    [flush],
  );

  const remove = useCallback(
    (id: string) => {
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
    },
    [restore],
  );

  const api = useMemo<IndicatorsApi>(() => ({ items, notices, add, change, remove }), [items, notices, add, change, remove]);
  return { api, refresh, error, clearError: () => setError(null) };
}
