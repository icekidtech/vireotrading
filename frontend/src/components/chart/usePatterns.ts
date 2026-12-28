"use client";

import type { ISeriesApi } from "lightweight-charts";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { answerSchema, markDrawing, PROVIDER_NAMES } from "@/lib/ai";
import type { TimeAxis } from "@/lib/chart-time";
import { BOX_NAMES, isBoxKind, type Drawing } from "@/lib/drawings";
import type { Candle } from "@/lib/market";
import { findPatterns, isAlreadyDrawn, patternDrawing } from "@/lib/patterns";
import { formatPrice } from "@/lib/precision";
import { noteToolUse } from "@/lib/feedback-prompt";
import { makeView } from "./useDrawings";

export interface Suggestion {
  drawing: Drawing;
  name: string;
  where: string;
  /** Why the AI marked it. */
  reason?: string;
}

export interface PatternsApi {
  /** Null until the person has asked. */
  suggestions: Suggestion[] | null;
  /** Whether a language model is set up on the server. Null while we do not know. */
  available: boolean | null;
  asking: boolean;
  /** What the AI said, or why it could not answer. */
  reply: string | null;
  find: () => void;
  ask: (instruction: string) => void;
  keep: (id: string) => void;
  keepAll: () => void;
  clear: () => void;
}

const NAMES: Partial<Record<Drawing["kind"], string>> = { fvg: "Gap", "breaker-block": "Breaker", rectangle: "Zone", "trend-line": "Trend line", "horizontal-line": "Level", "fib-retracement": "Fib" };

function describe(drawing: Drawing, reason?: string): Suggestion {
  const data = drawing.data as { price?: number; start?: { price: number }; end?: { price: number } };
  const where =
    data.price !== undefined
      ? formatPrice(data.price)
      : isBoxKind(drawing.kind)
        ? `${formatPrice(Math.min(data.start!.price, data.end!.price))} to ${formatPrice(Math.max(data.start!.price, data.end!.price))}`
        : `${formatPrice(data.start!.price)} → ${formatPrice(data.end!.price)}`;
  return { drawing, name: NAMES[drawing.kind] ?? (isBoxKind(drawing.kind) ? BOX_NAMES[drawing.kind] : drawing.kind), where, reason };
}

interface Options {
  symbol: string;
  timeframe: string;
  seriesRef: RefObject<ISeriesApi<"Candlestick"> | null>;
  getAxis: () => TimeAxis;
  /** The candles that are finished, so a mark cannot vanish because the forming one moved. */
  getFinished: () => Candle[];
  drawings: Drawing[];
  /** Saves a drawing, as if the person had placed it. */
  place: (drawing: Drawing) => void;
}

/**
 * Marks found by the rules or by the AI, shown as suggestions: drawn dashed but not saved until the person keeps them.
 * They belong to the candles they were found on, so changing market or timeframe clears them.
 */
export function usePatterns({ symbol, timeframe, seriesRef, getAxis, getFinished, drawings, place }: Options): PatternsApi {
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const views = useRef(new Map<string, () => void>());
  /** The request in flight, dropped when the chart changes. */
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/ai/status", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => setAvailable(response.ok && ((await response.json()) as { available?: boolean }).available === true))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const hide = useCallback((id: string) => {
    views.current.get(id)?.();
    views.current.delete(id);
  }, []);

  const hideAll = useCallback(() => {
    for (const id of [...views.current.keys()]) hide(id);
  }, [hide]);

  const show = useCallback(
    (found: Suggestion[]) => {
      const series = seriesRef.current;
      if (!series) return;
      hideAll();
      for (const { drawing } of found) {
        const dashed = { ...drawing, style: { ...drawing.style, line: "dashed" as const, fillOpacity: 0.1 } };
        const view = makeView(series, dashed, getAxis);
        view.apply(dashed, false);
        views.current.set(drawing.id, () => view.destroy());
      }
      setSuggestions(found);
    },
    [seriesRef, getAxis, hideAll],
  );

  const clear = useCallback(() => {
    request.current?.abort();
    request.current = null;
    hideAll();
    setSuggestions(null);
    setReply(null);
    setAsking(false);
  }, [hideAll]);

  const find = useCallback(() => {
    clear();
    const candles = getFinished();
    const last = candles.at(-1);
    if (!last) return;
    show(
      findPatterns(candles)
        .filter((pattern) => !isAlreadyDrawn(pattern, drawings))
        .map((pattern) => describe(patternDrawing(pattern, { id: crypto.randomUUID(), symbol, endTime: last.time }))),
    );
  }, [clear, getFinished, drawings, symbol, show]);

  const ask = useCallback(
    (instruction: string) => {
      clear();
      const controller = new AbortController();
      request.current = controller;
      setAsking(true);
      fetch("/api/ai/marks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol, timeframe, instruction }), signal: controller.signal, cache: "no-store" })
        .then(async (response) => {
          const body: unknown = await response.json().catch(() => null);
          if (controller.signal.aborted) return;
          if (!response.ok) {
            setReply((body as { message?: string } | null)?.message ?? "We are having a network problem. Please try again in a moment.");
            return;
          }
          const answer = answerSchema.parse(body);
          noteToolUse("ai-ask");
          setReply(answer.provider ? `${answer.reply} (Answered by ${PROVIDER_NAMES[answer.provider]}.)` : answer.reply);
          show(
            answer.marks.flatMap((mark) => {
              const drawing = markDrawing(mark, { id: crypto.randomUUID(), symbol });
              return drawing ? [describe(drawing, mark.reason)] : [];
            }),
          );
        })
        .catch(() => {
          if (!controller.signal.aborted) setReply("The AI could not answer just now.");
        })
        .finally(() => {
          if (request.current === controller) setAsking(false);
        });
    },
    [clear, symbol, timeframe, show],
  );

  const keep = useCallback(
    (id: string) => {
      const found = suggestions?.find((s) => s.drawing.id === id);
      if (!found) return;
      hide(id);
      place(found.drawing);
      noteToolUse("ai-marks");
      setSuggestions((all) => all?.filter((s) => s.drawing.id !== id) ?? null);
    },
    [suggestions, hide, place],
  );

  const keepAll = useCallback(() => {
    for (const { drawing } of suggestions ?? []) {
      hide(drawing.id);
      place(drawing);
    }
    setSuggestions(null);
    if (suggestions?.length) noteToolUse("ai-marks");
  }, [suggestions, hide, place]);

  useEffect(() => clear, [symbol, timeframe, clear]);

  return useMemo(() => ({ suggestions, available, asking, reply, find, ask, keep, keepAll, clear }), [suggestions, available, asking, reply, find, ask, keep, keepAll, clear]);
}
