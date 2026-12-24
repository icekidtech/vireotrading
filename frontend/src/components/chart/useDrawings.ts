"use client";

import type { IChartApi, IPriceLine, ISeriesApi, LineStyle } from "lightweight-charts";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { saveDrawingColorsAction, saveDrawingDefaultsAction } from "@/app/(app)/chart/actions";
import { TrendLineView, HANDLE_GRAB_PX, pointToScreen, screenToPoint, type Screen } from "./trend-line";
import type { TimeAxis } from "@/lib/chart-time";
import { createDrawing, deleteDrawing, deleteDrawings, listDrawings, updateDrawing, DrawingsError } from "@/lib/drawings-client";
import {
  DRAWING_COLORS,
  LINE_STYLE_CODE,
  MAX_SAVED_COLORS,
  MAX_DRAWINGS_PER_SYMBOL,
  distanceToSegment,
  readableTextOn,
  roundPrice,
  type Drawing,
  type DrawingStyle,
  type HorizontalLine,
  type Point,
} from "@/lib/drawings";

export type Tool = "cursor" | "horizontal-line" | "trend-line";

/** How close, in pixels, a pointer must be to a line to grab it. Fingers need more room than a mouse. */
const GRAB_MOUSE_PX = 6;
const GRAB_TOUCH_PX = 14;

/** What shows one drawing on the chart. A horizontal line is a price line; a trend line is drawn by the chart plugin. */
interface View {
  apply(drawing: Drawing, selected: boolean): void;
  destroy(): void;
}

interface Entry {
  drawing: Drawing;
  view: View;
  /** The look the server has, to go back to if saving a change fails. */
  saved: DrawingStyle;
  /** Style changes made but not yet sent, and the timer that will send them. */
  pending?: Partial<DrawingStyle>;
  timer?: ReturnType<typeof setTimeout>;
}

/** Style changes are sent once the person pauses, so dragging through colours sends one save, not hundreds. */
const SAVE_AFTER_MS = 350;

type Grab = "line" | "start" | "end" | "body";

interface Drag {
  id: string;
  part: Grab;
  startX: number;
  startY: number;
  startLineY: number;
  /** Where the trend line's ends were on screen when it was grabbed. */
  startEnds: { start: Screen; end: Screen } | null;
  startData: Drawing["data"];
  moved: boolean;
}

interface Options {
  symbol: string;
  chartRef: RefObject<IChartApi | null>;
  seriesRef: RefObject<ISeriesApi<"Candlestick"> | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  /** The look new lines start with: the user's own choice, or the built-in one. */
  /** The candles on the chart and how long one lasts: what a moment in time is turned into a position with. */
  getAxis: () => TimeAxis;
  defaultStyle: DrawingStyle;
  /** Colours the user picked themselves earlier, newest first. */
  savedColors: string[];
}

function lineOptions(drawing: HorizontalLine, selected: boolean) {
  const { color, width, line } = drawing.style;
  return {
    price: drawing.data.price,
    color,
    lineWidth: Math.min(width + (selected ? 1 : 0), 4) as 1 | 2 | 3 | 4,
    lineStyle: LINE_STYLE_CODE[line] as LineStyle,
    lineVisible: true,
    axisLabelVisible: true,
    title: "",
    axisLabelColor: color,
    axisLabelTextColor: readableTextOn(color),
  };
}

function makeView(series: ISeriesApi<"Candlestick">, drawing: Drawing, getAxis: () => TimeAxis): View {
  if (drawing.kind === "horizontal-line") {
    const line: IPriceLine = series.createPriceLine(lineOptions(drawing, false));
    return {
      apply: (next, selected) => {
        if (next.kind === "horizontal-line") line.applyOptions(lineOptions(next, selected));
      },
      destroy: () => series.removePriceLine(line),
    };
  }
  const trend = new TrendLineView(getAxis);
  series.attachPrimitive(trend);
  return {
    apply: (next, selected) => {
      if (next.kind === "trend-line") trend.set(next.data.start, next.data.end, next.style, selected);
    },
    destroy: () => series.detachPrimitive(trend),
  };
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/**
 * The drawing layer of the chart: loads the user's drawings for the market, lets them place a horizontal line with a
 * click, then select, drag, restyle and delete it. Each change shows at once and is saved in the background; if saving
 * fails, the change is undone and a message says so. Lines are anchored to a price, so they stay put when the chart is
 * scrolled, zoomed or switched to another timeframe.
 */
export function useDrawings({ symbol, chartRef, seriesRef, containerRef, getAxis, defaultStyle: initialDefault, savedColors: initialColors }: Options) {
  const [tool, setToolState] = useState<Tool>("cursor");
  const [selected, setSelected] = useState<Drawing | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Keep the line tool on after placing a line, so the next click places another. */
  const [stay, setStay] = useState(false);
  const [defaultStyle, setDefaultStyleState] = useState<DrawingStyle>(initialDefault);

  const entries = useRef(new Map<string, Entry>());
  /** The drawings on this market, for the list beside the chart. Refreshed whenever one is added, changed or removed. */
  const [items, setItems] = useState<Drawing[]>([]);
  const syncItems = useCallback(() => setItems(Array.from(entries.current.values(), (entry) => entry.drawing)), []);
  const toolRef = useRef<Tool>("cursor");
  const selectedIdRef = useRef<string | null>(null);
  const symbolRef = useRef(symbol);
  const stayRef = useRef(false);
  const defaultStyleRef = useRef(initialDefault);

  const flushStyleRef = useRef<(id: string) => void>(() => undefined);

  // ---- selection and tool ----
  const select = useCallback((id: string | null) => {
    const previous = selectedIdRef.current ? entries.current.get(selectedIdRef.current) : undefined;
    if (previous && selectedIdRef.current !== id) flushStyleRef.current(selectedIdRef.current!);
    if (previous) previous.view.apply(previous.drawing, false);
    selectedIdRef.current = id;
    const entry = id ? entries.current.get(id) : undefined;
    if (entry) entry.view.apply(entry.drawing, true);
    setSelected(entry ? entry.drawing : null);
  }, []);

  // The trend line tool takes two clicks. After the first, the line follows the pointer as a preview.
  const pendingRef = useRef<Point | null>(null);
  const previewRef = useRef<TrendLineView | null>(null);
  const cancelPending = useCallback(() => {
    pendingRef.current = null;
    if (previewRef.current) {
      seriesRef.current?.detachPrimitive(previewRef.current);
      previewRef.current = null;
    }
  }, [seriesRef]);
  const startPending = useCallback(
    (point: Point) => {
      const series = seriesRef.current;
      if (!series) return;
      cancelPending();
      pendingRef.current = point;
      const preview = new TrendLineView(getAxis);
      series.attachPrimitive(preview);
      preview.set(point, point, defaultStyleRef.current, false);
      previewRef.current = preview;
    },
    [seriesRef, getAxis, cancelPending],
  );

  const setTool = useCallback(
    (next: Tool) => {
      cancelPending();
      toolRef.current = next;
      setToolState(next);
      if (next !== "cursor") select(null);
    },
    [select, cancelPending],
  );

  // ---- changing drawings: show at once, save in the background, undo and say so if saving fails ----
  const addEntry = useCallback(
    (drawing: Drawing) => {
      const series = seriesRef.current;
      if (!series) return;
      const view = makeView(series, drawing, getAxis);
      view.apply(drawing, false);
      entries.current.set(drawing.id, { drawing, saved: drawing.style, view });
      syncItems();
    },
    [seriesRef, syncItems, getAxis],
  );

  const dropEntry = useCallback(
    (id: string) => {
      const entry = entries.current.get(id);
      if (!entry) return;
      entry.view.destroy();
      entries.current.delete(id);
      syncItems();
      if (selectedIdRef.current === id) {
        selectedIdRef.current = null;
        setSelected(null);
      }
    },
    [syncItems],
  );

  /** Moves a drawing: shows it at once. Used while dragging, and to put it back if the move can't be saved. */
  const setData = useCallback(
    (id: string, data: Drawing["data"]) => {
      const entry = entries.current.get(id);
      if (!entry) return;
      entry.drawing = { ...entry.drawing, data } as Drawing;
      entry.view.apply(entry.drawing, selectedIdRef.current === id);
      if (selectedIdRef.current === id) setSelected(entry.drawing);
      syncItems();
    },
    [syncItems],
  );

  /** Adds a finished drawing: shows it, selects it, and saves it in the background. */
  const place = useCallback(
    (drawing: Drawing) => {
      if (entries.current.size >= MAX_DRAWINGS_PER_SYMBOL) {
        setError("You've reached the drawing limit for this market. Delete some to add more.");
        return;
      }
      addEntry(drawing);
      select(drawing.id);
      createDrawing(drawing).catch((failure: unknown) => {
        dropEntry(drawing.id);
        setError(failure instanceof DrawingsError && failure.status === 409 ? failure.message : "Couldn't save that line. Try again.");
      });
    },
    [addEntry, dropEntry, select],
  );

  const remove = useCallback(
    (id: string) => {
      const entry = entries.current.get(id);
      if (!entry) return;
      const drawing = entry.drawing;
      dropEntry(id);
      deleteDrawing(id).catch(() => {
        // Not deleted after all: put it back.
        if (symbolRef.current !== drawing.symbol) return;
        addEntry(drawing);
        setError("Couldn't delete that line. Try again.");
      });
    },
    [addEntry, dropEntry],
  );

  /** Deletes several lines at once, with one request. Not deleted after all: they all come back. */
  const removeMany = useCallback(
    (ids: string[]) => {
      const gone = ids.map((id) => entries.current.get(id)?.drawing).filter((drawing): drawing is Drawing => drawing !== undefined);
      if (gone.length === 0) return;
      for (const drawing of gone) {
        const entry = entries.current.get(drawing.id);
        if (entry) clearTimeout(entry.timer);
        dropEntry(drawing.id);
      }
      deleteDrawings(gone.map((drawing) => drawing.id)).catch(() => {
        if (symbolRef.current !== gone[0]!.symbol) return;
        for (const drawing of gone) addEntry(drawing);
        setError("Couldn't delete those lines. Try again.");
      });
    },
    [addEntry, dropEntry],
  );

  const removeSelected = useCallback(() => {
    if (selectedIdRef.current) remove(selectedIdRef.current);
  }, [remove]);

  // ---- the look new lines start with, saved to the account ----
  const savedDefaultRef = useRef(initialDefault);
  const saveDefault = useCallback((next: DrawingStyle) => {
    const before = savedDefaultRef.current;
    defaultStyleRef.current = next;
    setDefaultStyleState(next);
    saveDrawingDefaultsAction(next)
      .then((saved) => {
        if (!saved) throw new Error("not saved");
        savedDefaultRef.current = next;
      })
      .catch(() => {
        defaultStyleRef.current = before;
        setDefaultStyleState(before);
        setError("Couldn't save your default style. Try again.");
      });
  }, []);

  const defaultTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** Sends the style changes waiting for one line. Not saved: the line goes back to the look the server has. */
  const flushStyle = useCallback((id: string) => {
    const entry = entries.current.get(id);
    if (!entry?.pending) return;
    clearTimeout(entry.timer);
    const changes = entry.pending;
    entry.pending = undefined;
    entry.timer = undefined;
    updateDrawing(id, { style: changes })
      .then(() => {
        const current = entries.current.get(id);
        if (current) current.saved = { ...current.saved, ...changes };
      })
      .catch(() => {
        const current = entries.current.get(id);
        if (!current) return;
        current.drawing = { ...current.drawing, style: current.saved };
        current.view.apply(current.drawing, selectedIdRef.current === id);
        if (selectedIdRef.current === id) setSelected(current.drawing);
        setError("Couldn't save that change. Try again.");
      });
  }, []);

  useEffect(() => {
    flushStyleRef.current = flushStyle;
  }, [flushStyle]);

  /**
   * Changes the selected line at once. The same look becomes the one new lines start with (as in TradingView), so
   * the next line comes out the way this one was just set. Both are saved after a short pause.
   */
  const restyle = useCallback(
    (changes: Partial<DrawingStyle>) => {
      const id = selectedIdRef.current;
      const entry = id ? entries.current.get(id) : undefined;
      if (!id || !entry) return;
      entry.drawing = { ...entry.drawing, style: { ...entry.drawing.style, ...changes } };
      entry.view.apply(entry.drawing, true);
      setSelected(entry.drawing);
      syncItems();
      entry.pending = { ...entry.pending, ...changes };
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => flushStyle(id), SAVE_AFTER_MS);

      const next = { ...defaultStyleRef.current, ...changes };
      defaultStyleRef.current = next;
      setDefaultStyleState(next);
      clearTimeout(defaultTimer.current);
      defaultTimer.current = setTimeout(() => saveDefault(next), SAVE_AFTER_MS);
    },
    [flushStyle, saveDefault, syncItems],
  );

  const changeDefault = useCallback((changes: Partial<DrawingStyle>) => {
    const next = { ...defaultStyleRef.current, ...changes };
    defaultStyleRef.current = next;
    setDefaultStyleState(next);
    clearTimeout(defaultTimer.current);
    defaultTimer.current = setTimeout(() => saveDefault(next), SAVE_AFTER_MS);
  }, [saveDefault]);

  // ---- the user's own colours, kept as extra presets ----
  const [savedColors, setSavedColors] = useState<string[]>(initialColors);
  const savedColorsRef = useRef(initialColors);
  const storeColors = useCallback((next: string[]) => {
    const before = savedColorsRef.current;
    savedColorsRef.current = next;
    setSavedColors(next);
    saveDrawingColorsAction(next)
      .then((saved) => {
        if (!saved) throw new Error("not saved");
      })
      .catch(() => {
        savedColorsRef.current = before;
        setSavedColors(before);
        setError("Couldn't save that colour. Try again.");
      });
  }, []);
  /** A colour the user chose is kept as a preset (newest first), unless it already is one of the built-in ones. */
  const rememberColor = useCallback(
    (color: string) => {
      const hex = color.toLowerCase();
      if ((DRAWING_COLORS as readonly string[]).includes(hex) || savedColorsRef.current[0] === hex) return;
      storeColors([hex, ...savedColorsRef.current.filter((saved) => saved !== hex)].slice(0, MAX_SAVED_COLORS));
    },
    [storeColors],
  );
  const forgetColors = useCallback(() => storeColors([]), [storeColors]);
  const palette = { saved: savedColors, remember: rememberColor, clear: forgetColors };

  const toggleStay = useCallback(() => {
    stayRef.current = !stayRef.current;
    setStay(stayRef.current);
  }, []);

  // ---- load this market's drawings ----
  useEffect(() => {
    symbolRef.current = symbol;
    const series = seriesRef.current;
    if (!series || !symbol) return;
    const controller = new AbortController();
    const mine = entries.current;

    listDrawings(symbol, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        for (const drawing of list) addEntry(drawing);
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof DrawingsError || failure instanceof Error) setError("Couldn't load your drawings. Refresh to try again.");
      });

    return () => {
      controller.abort();
      cancelPending();
      for (const [id, entry] of mine) {
        flushStyle(id);
        entry.view.destroy();
      }
      mine.clear();
      setItems([]);
      selectedIdRef.current = null;
      setSelected(null);
      setError(null);
    };
  }, [symbol, seriesRef, addEntry, flushStyle, cancelPending]);

  // ---- the pointer: place, select, drag ----
  useEffect(() => {
    const container = containerRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!container || !chart || !series) return;

    let drag: Drag | null = null;
    let readout: number | undefined;

    const local = (event: PointerEvent) => {
      const box = container.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    /** Inside the price area: not on the price axis at the right, nor the time axis at the bottom. */
    const inPane = (x: number, y: number) =>
      x >= 0 && y >= 0 && x <= container.clientWidth - chart.priceScale("right").width() && y <= container.clientHeight - chart.timeScale().height();
    const paneBottom = () => container.clientHeight - chart.timeScale().height();
    const setCursor = (cursor: "crosshair" | "ns-resize" | "move" | "pointer" | null) => {
      if (cursor) container.dataset.cursor = cursor;
      else delete container.dataset.cursor;
    };
    const endsOf = (drawing: Drawing) => {
      if (drawing.kind !== "trend-line") return null;
      const start = pointToScreen(chart, series, getAxis(), drawing.data.start);
      const end = pointToScreen(chart, series, getAxis(), drawing.data.end);
      return start && end ? { start, end } : null;
    };

    /** What is under the pointer: the closest drawing (or one of its handles) within reach. A selected line's handles win. */
    const hitTest = (x: number, y: number, reach: number): { id: string; part: Grab } | null => {
      let best: { id: string; part: Grab; score: number } | null = null;
      const consider = (id: string, part: Grab, distance: number, limit: number, bonus = 0) => {
        if (distance > limit) return;
        const score = distance - bonus;
        if (!best || score < best.score) best = { id, part, score };
      };
      for (const { drawing } of entries.current.values()) {
        if (drawing.kind === "horizontal-line") {
          const lineY = series.priceToCoordinate(drawing.data.price);
          if (lineY !== null) consider(drawing.id, "line", Math.abs(lineY - y), reach);
          continue;
        }
        const ends = endsOf(drawing);
        if (!ends) continue;
        if (drawing.id === selectedIdRef.current) {
          const handle = Math.max(reach, HANDLE_GRAB_PX);
          consider(drawing.id, "start", Math.hypot(x - ends.start.x, y - ends.start.y), handle, 1000);
          consider(drawing.id, "end", Math.hypot(x - ends.end.x, y - ends.end.y), handle, 1000);
        }
        consider(drawing.id, "body", distanceToSegment(x, y, ends.start.x, ends.start.y, ends.end.x, ends.end.y), reach);
      }
      return best ? { id: (best as { id: string }).id, part: (best as { part: Grab }).part } : null;
    };
    const cursorFor = (part: Grab) => (part === "line" ? "ns-resize" : part === "body" ? "move" : "pointer");
    const toolCursor = () => (toolRef.current === "cursor" ? null : "crosshair");

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const { x, y } = local(event);
      if (!inPane(x, y)) return;

      if (toolRef.current === "horizontal-line") {
        const price = series.coordinateToPrice(y);
        if (price === null || price <= 0) return;
        event.preventDefault();
        event.stopPropagation();
        place({ id: crypto.randomUUID(), symbol: symbolRef.current, kind: "horizontal-line", data: { price: roundPrice(price) }, style: defaultStyleRef.current });
        if (!stayRef.current) setTool("cursor"); // like TradingView: one line per pick, unless "stay in drawing mode" is on
        return;
      }

      if (toolRef.current === "trend-line") {
        const point = screenToPoint(chart, series, getAxis(), x, y);
        if (!point) return;
        event.preventDefault();
        event.stopPropagation();
        const first = pendingRef.current;
        if (!first) {
          startPending(point); // the first click: the start of the line follows the pointer from here
          return;
        }
        const from = pointToScreen(chart, series, getAxis(), first);
        if (from && Math.hypot(from.x - x, from.y - y) < 4) return; // a second click on the same spot isn't a line
        cancelPending();
        place({ id: crypto.randomUUID(), symbol: symbolRef.current, kind: "trend-line", data: { start: first, end: point }, style: defaultStyleRef.current });
        if (!stayRef.current) setTool("cursor");
        return;
      }

      const grabbed = hitTest(x, y, event.pointerType === "touch" ? GRAB_TOUCH_PX : GRAB_MOUSE_PX);
      const entry = grabbed ? entries.current.get(grabbed.id) : undefined;
      if (!grabbed || !entry) {
        select(null); // a click on empty chart just clears the selection; the chart still pans
        return;
      }

      event.preventDefault();
      event.stopPropagation(); // the chart must not start panning
      select(grabbed.id);
      drag = {
        id: grabbed.id,
        part: grabbed.part,
        startX: x,
        startY: y,
        startLineY: entry.drawing.kind === "horizontal-line" ? (series.priceToCoordinate(entry.drawing.data.price) ?? y) : y,
        startEnds: endsOf(entry.drawing),
        startData: entry.drawing.data,
        moved: false,
      };
      chart.applyOptions({ handleScroll: false, handleScale: false });
      container.setPointerCapture(event.pointerId);
      setCursor(cursorFor(grabbed.part));
    };

    const onMove = (event: PointerEvent) => {
      const { x, y } = local(event);
      if (!drag) {
        if (toolRef.current === "trend-line" && pendingRef.current) {
          const point = screenToPoint(chart, series, getAxis(), x, y);
          if (point) previewRef.current?.set(pendingRef.current, point, defaultStyleRef.current, false);
        }
        if (toolRef.current !== "cursor") return setCursor("crosshair");
        const over = inPane(x, y) ? hitTest(x, y, GRAB_MOUSE_PX) : null;
        return setCursor(over ? cursorFor(over.part) : toolCursor());
      }

      const entry = entries.current.get(drag.id);
      if (!entry) return;
      const clampedY = Math.min(Math.max(y, 0), paneBottom());
      let data: Drawing["data"] | null = null;

      if (drag.part === "line") {
        const price = series.coordinateToPrice(Math.min(Math.max(drag.startLineY + (y - drag.startY), 0), paneBottom()));
        if (price !== null && price > 0) data = { price: roundPrice(price) };
      } else if (drag.startEnds && entry.drawing.kind === "trend-line") {
        const current = entry.drawing.data;
        if (drag.part === "start" || drag.part === "end") {
          const point = screenToPoint(chart, series, getAxis(), x, clampedY);
          if (point) data = drag.part === "start" ? { start: point, end: current.end } : { start: current.start, end: point };
        } else {
          const dx = x - drag.startX;
          const dy = Math.min(Math.max(y, 0), paneBottom()) - drag.startY;
          const start = screenToPoint(chart, series, getAxis(), drag.startEnds.start.x + dx, drag.startEnds.start.y + dy);
          const end = screenToPoint(chart, series, getAxis(), drag.startEnds.end.x + dx, drag.startEnds.end.y + dy);
          if (start && end) data = { start, end };
        }
      }
      if (!data) return;
      drag.moved = true;
      entry.drawing = { ...entry.drawing, data } as Drawing;
      entry.view.apply(entry.drawing, true);
      readout ??= window.requestAnimationFrame(() => {
        readout = undefined;
        if (selectedIdRef.current === entry.drawing.id) setSelected(entry.drawing);
      });
    };

    const finish = (event: PointerEvent) => {
      if (!drag) return;
      const done = drag;
      drag = null;
      chart.applyOptions({ handleScroll: true, handleScale: true });
      if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
      setCursor(toolCursor());

      const entry = entries.current.get(done.id);
      if (!done.moved || !entry) return;
      syncItems();
      updateDrawing(done.id, { data: entry.drawing.data }).catch(() => {
        setData(done.id, done.startData); // not saved: back where it was
        setError("Couldn't save that move. Try again.");
      });
    };

    container.addEventListener("pointerdown", onDown, { capture: true });
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerup", finish);
    container.addEventListener("pointercancel", finish);
    return () => {
      container.removeEventListener("pointerdown", onDown, { capture: true });
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerup", finish);
      container.removeEventListener("pointercancel", finish);
      window.cancelAnimationFrame(readout ?? 0);
      delete container.dataset.cursor;
      chart.applyOptions({ handleScroll: true, handleScale: true });
    };
  }, [containerRef, chartRef, seriesRef, getAxis, place, select, setTool, setData, syncItems, startPending, cancelPending]);

  // The cursor follows the active tool.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (tool !== "cursor") container.dataset.cursor = "crosshair";
    else if (container.dataset.cursor === "crosshair") delete container.dataset.cursor;
  }, [tool, containerRef]);

  // ---- the keyboard ----
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.key === "Delete" || event.key === "Backspace") && selectedIdRef.current) {
        event.preventDefault();
        removeSelected();
      } else if (event.key === "Escape") {
        setTool("cursor");
        select(null);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [removeSelected, select, setTool]);

  return {
    tool,
    setTool,
    selected,
    restyle,
    items,
    removeMany,
    select,
    removeSelected,
    error,
    clearError: () => setError(null),
    stay,
    toggleStay,
    defaultStyle,
    palette,
    changeDefault,
  };
}
