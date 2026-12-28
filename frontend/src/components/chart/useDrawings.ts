"use client";

import type { IChartApi, IPriceLine, ISeriesApi, LineStyle } from "lightweight-charts";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { saveDrawingColorsAction, saveDrawingDefaultsAction } from "@/app/(app)/chart/actions";
import { FibExtensionView, FibView, isExtensionPoint, type ExtensionPart } from "./fib";
import { CurveView } from "./curve";
import { FibChannelView, FibCirclesView, FibFanView, FibSpiralView, FibTimeZonesView } from "./fib-shapes";
import { PositionView, isPositionPart, type PositionPart } from "./position-view";
import { clampEntry, clampStop, clampTarget, isOrdered, isPositionDrawing, round, sideOf } from "@/lib/position";
import { priceTick } from "@/lib/precision";
import { buildDrawing, clicksFor, isMultiClickKind, type MultiClickKind } from "@/lib/placing";
import { RectangleView, isRectPart, type RectPart } from "./rectangle";
import { TrendLineView, VerticalLineView, HANDLE_GRAB_PX, pointToScreen, screenToPoint, timeToX, xToTime, type Screen } from "./trend-line";
import type { TimeAxis } from "@/lib/chart-time";
import { History, type Action } from "@/lib/history";
import { createDrawing, deleteDrawing, deleteDrawings, listDrawings, restoreDrawings, updateDrawing, DrawingsError } from "@/lib/drawings-client";
import {
  boxLook,
  isBoxDrawing,
  isBoxKind,
  type Bias,
  type BoxKind,
  DRAWING_COLORS,
  LINE_STYLE_CODE,
  MAX_SAVED_COLORS,
  MAX_DRAWINGS_PER_SYMBOL,
  distanceToLine,
  EXTEND_RIGHT_KINDS,
  isThreePoint,
  isTwoPoint,
  TWO_POINT_EXTENSION,
  type DrawingKind,
  readableTextOn,
  roundPrice,
  type Drawing,
  type DrawingStyle,
  type HorizontalLine,
  type Point,
} from "@/lib/drawings";
import { noteToolUse } from "@/lib/feedback-prompt";

/** The cursor, one of the drawing tools, the eraser (click or sweep across drawings to delete them) or zoom (drag a box to zoom into it). */
export type Tool = "cursor" | DrawingKind | "eraser" | "zoom";

/** How close, in pixels, a pointer must be to a line to grab it. Fingers need more room than a mouse. */
const GRAB_MOUSE_PX = 6;
const GRAB_TOUCH_PX = 14;

/** What shows one drawing on the chart. A horizontal line is a price line; a trend line is drawn by the chart plugin. */
export interface View {
  apply(drawing: Drawing, selected: boolean, hovered?: boolean): void;
  /** Distance, in pixels, from a spot to this drawing, when it has a shape of its own to measure. */
  distance?(x: number, y: number, paneWidth: number): number | null;
  /** For a rectangle or a Fibonacci extension: which part (a corner, a side, a point, the inside) is under a spot, with how far away it is. */
  hit?(x: number, y: number, reach: number, selected: boolean, paneWidth: number): { part: Grab; distance: number; bonus: number } | null;
  destroy(): void;
}

interface Entry {
  drawing: Drawing;
  view: View;
  /** The look the server has, to go back to if saving a change fails. */
  saved: DrawingStyle;
  /** The look as of the last style change sent: what the next change is measured from, for undo. */
  sent: DrawingStyle;
  /** Style changes made but not yet sent, and the timer that will send them. */
  pending?: Partial<DrawingStyle>;
  timer?: ReturnType<typeof setTimeout>;
}

/** Style changes are sent once the person pauses, so dragging through colours sends one save, not hundreds. */
const SAVE_AFTER_MS = 350;

type Grab = "line" | "vline" | "start" | "end" | RectPart | ExtensionPart | PositionPart;

interface Drag {
  id: string;
  part: Grab;
  startX: number;
  startY: number;
  startLineY: number;
  startLineX: number;
  /** Where the trend line's ends were on screen when it was grabbed. */
  startEnds: { start: Screen; end: Screen } | null;
  /** Where a Fibonacci extension's three points were on screen when it was grabbed. */
  startThree: { a: Screen; b: Screen; c: Screen } | null;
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

/** The name written inside a gap or block: "Bullish FVG", "Bearish breaker". Plain rectangles have none. */
function boxLabel(kind: BoxKind, bias: Bias | undefined): string {
  if (kind === "rectangle") return "";
  const name = kind === "fvg" ? "FVG" : "Breaker";
  return `${bias === "bearish" ? "Bearish" : "Bullish"} ${name}`;
}

export function makeView(series: ISeriesApi<"Candlestick">, drawing: Drawing, getAxis: () => TimeAxis): View {
  if (drawing.kind === "horizontal-line") {
    const line: IPriceLine = series.createPriceLine(lineOptions(drawing, false));
    return {
      apply: (next, selected) => {
        if (next.kind === "horizontal-line") line.applyOptions(lineOptions(next, selected));
      },
      destroy: () => series.removePriceLine(line),
    };
  }
  if (drawing.kind === "vertical-line") {
    const vertical = new VerticalLineView(getAxis);
    series.attachPrimitive(vertical);
    return {
      apply: (next, selected) => {
        if (next.kind === "vertical-line") vertical.set(next.data.time, next.style, selected);
      },
      destroy: () => series.detachPrimitive(vertical),
    };
  }
  if (drawing.kind === "fib-retracement") {
    const fib = new FibView(getAxis);
    series.attachPrimitive(fib);
    return {
      apply: (next, selected, hovered) => {
        if (next.kind === "fib-retracement") fib.set(next.data.start, next.data.end, next.style, selected, hovered, next.data.levels, next.data.extendRight ?? false);
      },
      distance: (x, y, paneWidth) => fib.distanceTo(x, y, paneWidth),
      destroy: () => series.detachPrimitive(fib),
    };
  }
  if (drawing.kind === "curve") {
    const curve = new CurveView(getAxis);
    series.attachPrimitive(curve);
    return {
      apply: (next, selected, hovered) => {
        if (next.kind === "curve") curve.set(next.data.a, next.data.b, next.data.c, next.style, selected, hovered);
      },
      hit: (x, y, reach) => curve.hit(x, y, reach),
      destroy: () => series.detachPrimitive(curve),
    };
  }
  if (isPositionDrawing(drawing)) {
    const position = new PositionView(getAxis);
    series.attachPrimitive(position);
    return {
      apply: (next, selected, hovered) => {
        if (isPositionDrawing(next)) position.set(next.data, next.style, selected, hovered);
      },
      hit: (x, y, reach, selected) => position.hit(x, y, reach, selected),
      destroy: () => series.detachPrimitive(position),
    };
  }
  if (drawing.kind === "fib-channel") {
    const channel = new FibChannelView(getAxis);
    series.attachPrimitive(channel);
    return {
      apply: (next, selected, hovered) => {
        if (next.kind === "fib-channel") channel.set(next.data.a, next.data.b, next.data.c, next.style, selected, hovered, next.data.levels, next.data.extendRight ?? false);
      },
      hit: (x, y, reach, _selected, paneWidth) => channel.hit(x, y, reach, paneWidth),
      destroy: () => series.detachPrimitive(channel),
    };
  }
  if (drawing.kind === "fib-fan") {
    const fan = new FibFanView(getAxis);
    series.attachPrimitive(fan);
    return {
      apply: (next, selected, hovered) => {
        if (next.kind === "fib-fan") fan.set(next.data.start, next.data.end, next.style, selected, hovered, next.data.levels, next.data.extendRight ?? false);
      },
      distance: (x, y) => fan.distanceTo(x, y),
      destroy: () => series.detachPrimitive(fan),
    };
  }
  if (drawing.kind === "fib-time-zones") {
    const zones = new FibTimeZonesView(getAxis);
    series.attachPrimitive(zones);
    return {
      apply: (next, selected, hovered) => {
        if (next.kind === "fib-time-zones") zones.set(next.data.start, next.data.end, next.style, selected, hovered, next.data.levels);
      },
      distance: (x) => zones.distanceTo(x),
      destroy: () => series.detachPrimitive(zones),
    };
  }
  if (drawing.kind === "fib-circles") {
    const circles = new FibCirclesView(getAxis);
    series.attachPrimitive(circles);
    return {
      apply: (next, selected, hovered) => {
        if (next.kind === "fib-circles") circles.set(next.data.start, next.data.end, next.style, selected, hovered, next.data.levels);
      },
      distance: (x, y) => circles.distanceTo(x, y),
      destroy: () => series.detachPrimitive(circles),
    };
  }
  if (drawing.kind === "fib-spiral") {
    const spiral = new FibSpiralView(getAxis);
    series.attachPrimitive(spiral);
    return {
      apply: (next, selected, hovered) => {
        if (next.kind === "fib-spiral") spiral.set(next.data.start, next.data.end, next.style, selected, hovered, next.data.clockwise ?? false);
      },
      distance: (x, y, paneWidth) => spiral.distanceTo(x, y, paneWidth),
      destroy: () => series.detachPrimitive(spiral),
    };
  }
  if (drawing.kind === "fib-extension") {
    const extension = new FibExtensionView(getAxis);
    series.attachPrimitive(extension);
    return {
      apply: (next, selected, hovered) => {
        if (next.kind === "fib-extension") extension.set(next.data.a, next.data.b, next.data.c, next.style, selected, hovered, next.data.levels, next.data.extendRight ?? false);
      },
      hit: (x, y, reach, _selected, paneWidth) => extension.hit(x, y, reach, paneWidth),
      destroy: () => series.detachPrimitive(extension),
    };
  }
  if (isBoxKind(drawing.kind)) {
    const rectangle = new RectangleView(getAxis);
    series.attachPrimitive(rectangle);
    return {
      apply: (next, selected, hovered) => {
        if (isBoxDrawing(next)) rectangle.set(next.data.start, next.data.end, next.style, selected, hovered, next.data.extendRight ?? false, boxLabel(next.kind, next.data.bias));
      },
      hit: (x, y, reach, selected, paneWidth) => rectangle.hit(x, y, reach, selected, paneWidth),
      destroy: () => series.detachPrimitive(rectangle),
    };
  }
  const trend = new TrendLineView(getAxis, TWO_POINT_EXTENSION[drawing.kind]);
  series.attachPrimitive(trend);
  return {
    apply: (next, selected, hovered) => {
      if (isTwoPoint(next)) trend.set(next.data.start, next.data.end, next.style, selected, hovered);
    },
    destroy: () => series.detachPrimitive(trend),
  };
}

/** Boxes you type into. A tick box, switch, slider or colour swatch is not one: the keyboard shortcuts still work after using them. */
const TEXT_INPUT_TYPES = new Set(["text", "search", "number", "email", "url", "password", "tel"]);
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || (target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type)));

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
  /** The chart was zoomed with the zoom tool: the price scale no longer fits itself to the candles. */
  const [zoomed, setZoomed] = useState(false);
  const [defaultStyle, setDefaultStyleState] = useState<DrawingStyle>(initialDefault);

  const entries = useRef(new Map<string, Entry>());

  // What can be undone and redone on this market.
  const [history] = useState(() => new History());
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const syncHistory = useCallback(() => {
    setCanUndo(history.canUndo);
    setCanRedo(history.canRedo);
  }, [history]);
  const record = useCallback(
    (action: Action) => {
      history.record(action);
      syncHistory();
    },
    [history, syncHistory],
  );
  /** The drawings on this market, for the list beside the chart. Refreshed whenever one is added, changed or removed. */
  const [items, setItems] = useState<Drawing[]>([]);
  const syncItems = useCallback(() => setItems(Array.from(entries.current.values(), (entry) => entry.drawing)), []);
  const toolRef = useRef<Tool>("cursor");
  const selectedIdRef = useRef<string | null>(null);
  const symbolRef = useRef(symbol);
  const stayRef = useRef(false);
  const defaultStyleRef = useRef(initialDefault);

  // The two-point line under the pointer shows its handles, so you can see where it can be grabbed.
  const hoverIdRef = useRef<string | null>(null);
  const setHover = useCallback((id: string | null) => {
    if (hoverIdRef.current === id) return;
    const was = hoverIdRef.current ? entries.current.get(hoverIdRef.current) : undefined;
    if (was) was.view.apply(was.drawing, selectedIdRef.current === was.drawing.id, false);
    hoverIdRef.current = id;
    const now = id ? entries.current.get(id) : undefined;
    if (now) now.view.apply(now.drawing, selectedIdRef.current === id, true);
  }, []);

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

  // Tools that take several clicks (two for most, three for the Fibonacci extension and channel). After the first, a preview follows the pointer.
  const pendingRef = useRef<Point[]>([]);
  /** The zoom tool, when it was clicked rather than dragged: the first corner and the box that follows the pointer to the second. */
  const zoomCornerRef = useRef<{ x: number; y: number; box: HTMLDivElement } | null>(null);
  const previewRef = useRef<{ view: View; kind: MultiClickKind } | null>(null);
  const cancelPending = useCallback(() => {
    pendingRef.current = [];
    zoomCornerRef.current?.box.remove();
    zoomCornerRef.current = null;
    previewRef.current?.view.destroy();
    previewRef.current = null;
  }, []);
  /** Shows the drawing as it would be if the next click were here. */
  const showPreview = useCallback(
    (cursor: Point) => {
      const series = seriesRef.current;
      const kind = previewRef.current?.kind;
      if (!series || !kind || !previewRef.current) return;
      const draft = buildDrawing(kind, [...pendingRef.current, cursor], { id: "preview", symbol: symbolRef.current, style: defaultStyleRef.current }, true, getAxis().barSeconds);
      previewRef.current.view.apply(draft, false);
    },
    [seriesRef, getAxis],
  );
  /** Records a click of a multi-click tool that is not the last, and starts the preview on the first. */
  const addPending = useCallback(
    (point: Point, kind: MultiClickKind) => {
      const series = seriesRef.current;
      if (!series) return;
      pendingRef.current = [...pendingRef.current, point];
      if (!previewRef.current) {
        const draft = buildDrawing(kind, [point], { id: "preview", symbol: symbolRef.current, style: defaultStyleRef.current }, true, getAxis().barSeconds);
        previewRef.current = { view: makeView(series, draft, getAxis), kind };
      }
      showPreview(point);
    },
    [seriesRef, getAxis, showPreview],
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
      entries.current.set(drawing.id, { drawing, saved: drawing.style, sent: drawing.style, view });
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
      if (hoverIdRef.current === id) hoverIdRef.current = null;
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

  /**
   * Something that was shown could not be saved (or undone). The page and the server may now disagree, so show what
   * the server has, and start the undo history again from there.
   */
  const resync = useCallback(() => {
    history.clear();
    syncHistory();
    const market = symbolRef.current;
    if (!market) return;
    listDrawings(market)
      .then((list) => {
        if (symbolRef.current !== market) return;
        for (const id of [...entries.current.keys()]) dropEntry(id);
        for (const drawing of list) addEntry(drawing);
      })
      .catch(() => setError("Couldn't load your drawings. Refresh to try again."));
  }, [history, syncHistory, dropEntry, addEntry]);

  /** Shows a drawing with this look at once, and counts it as what the server has (it is being saved, or was just restored). */
  const setStyleLocal = useCallback(
    (id: string, style: DrawingStyle) => {
      const entry = entries.current.get(id);
      if (!entry) return;
      clearTimeout(entry.timer);
      entry.pending = undefined;
      entry.drawing = { ...entry.drawing, style };
      entry.saved = style;
      entry.sent = style;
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
      record({ type: "create", drawing });
      createDrawing(drawing).catch((failure: unknown) => {
        dropEntry(drawing.id);
        history.clear();
        syncHistory();
        setError(failure instanceof DrawingsError && failure.status === 409 ? failure.message : "Couldn't save that line. Try again.");
      });
    },
    [addEntry, dropEntry, select, record, history, syncHistory],
  );

  const remove = useCallback(
    (id: string) => {
      const entry = entries.current.get(id);
      if (!entry) return;
      const drawing = entry.drawing;
      clearTimeout(entry.timer);
      dropEntry(id);
      record({ type: "delete", drawings: [drawing] });
      deleteDrawing(id).catch(() => {
        // Not deleted after all: put it back.
        if (symbolRef.current !== drawing.symbol) return;
        addEntry(drawing);
        history.clear();
        syncHistory();
        setError("Couldn't delete that line. Try again.");
      });
    },
    [addEntry, dropEntry, record, history, syncHistory],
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
      record({ type: "delete", drawings: gone });
      deleteDrawings(gone.map((drawing) => drawing.id)).catch(() => {
        if (symbolRef.current !== gone[0]!.symbol) return;
        for (const drawing of gone) addEntry(drawing);
        history.clear();
        syncHistory();
        setError("Couldn't delete those lines. Try again.");
      });
    },
    [addEntry, dropEntry, record, history, syncHistory],
  );

  /** Changes the selected drawing's data (its levels, its "extend right" switch). One step in the undo history, saved at once. */
  const changeSelectedData = useCallback(
    (change: (data: Drawing["data"], kind: DrawingKind) => Drawing["data"] | null) => {
      const entry = selectedIdRef.current ? entries.current.get(selectedIdRef.current) : undefined;
      if (!entry) return;
      const id = entry.drawing.id;
      const before = entry.drawing.data;
      const after = change(before, entry.drawing.kind);
      if (!after) return;
      setData(id, after);
      record({ type: "data", id, before, after });
      updateDrawing(id, { data: after }).catch(() => {
        setData(id, before);
        history.clear();
        syncHistory();
        setError("Couldn't save that change. Try again.");
      });
    },
    [setData, record, history, syncHistory],
  );

  /** Switches the levels of the selected Fibonacci drawing. At least one stays on. */
  const setSelectedLevels = useCallback(
    (levels: number[]) => changeSelectedData((data) => (levels.length > 0 && "levels" in data ? ({ ...data, levels } as Drawing["data"]) : null)),
    [changeSelectedData],
  );

  /** Points the selected gap or block the other way: the direction, and the green or red it is drawn in, change together as one step. */
  const setSelectedBias = useCallback(
    (bias: Bias) => {
      const entry = selectedIdRef.current ? entries.current.get(selectedIdRef.current) : undefined;
      if (!entry || !isBoxDrawing(entry.drawing) || entry.drawing.kind === "rectangle") return;
      const id = entry.drawing.id;
      const kind = entry.drawing.kind;
      const before = entry.drawing.data;
      if ((before.bias ?? "bullish") === bias) return;
      const after = { ...before, bias };
      const styleBefore = entry.drawing.style;
      const look = boxLook(kind, bias);
      const styleAfter = { ...styleBefore, color: look.color, fill: look.fill };
      setData(id, after);
      setStyleLocal(id, styleAfter);
      record({ type: "data", id, before, after, styleBefore, styleAfter });
      updateDrawing(id, { data: after, style: { color: styleAfter.color, fill: styleAfter.fill } }).catch(() => {
        setData(id, before);
        setStyleLocal(id, styleBefore);
        history.clear();
        syncHistory();
        setError("Couldn't save that change. Try again.");
      });
    },
    [setData, setStyleLocal, record, history, syncHistory],
  );

  /** Sets the entry, stop or target of the selected position to typed prices. Refused (nothing changes) if they would be the wrong way round. */
  const setSelectedPosition = useCallback(
    (changes: { entry?: number; stop?: number; target?: number }) =>
      changeSelectedData((data, kind) => {
        if (kind !== "long-position" && kind !== "short-position") return null;
        const current = data as Extract<Drawing, { kind: "long-position" }>["data"];
        const entry = changes.entry ?? current.entry.price;
        const stop = changes.stop ?? current.stopPrice;
        const target = changes.target ?? current.targetPrice;
        if (![entry, stop, target].every((value) => Number.isFinite(value) && value > 0 && value <= 1e9)) return null;
        if (!isOrdered(sideOf(kind), entry, stop, target)) {
          setError(kind === "long-position" ? "For a long position the stop is below the entry and the target above it." : "For a short position the target is below the entry and the stop above it.");
          return null;
        }
        return { ...current, entry: { ...current.entry, price: round(entry) }, stopPrice: round(stop), targetPrice: round(target) };
      }),
    [changeSelectedData],
  );

  /** Turns the selected spiral the other way round: clockwise or anticlockwise. */
  const setSelectedClockwise = useCallback(
    (clockwise: boolean) => changeSelectedData((data, kind) => (kind === "fib-spiral" ? ({ ...(data as object), clockwise } as Drawing["data"]) : null)),
    [changeSelectedData],
  );

  /** Makes the selected rectangle carry on to the right edge of the chart, or stop at its corner. */
  const setSelectedExtendRight = useCallback(
    (extendRight: boolean) => changeSelectedData((data, kind) => ((EXTEND_RIGHT_KINDS as readonly string[]).includes(kind) ? ({ ...(data as object), extendRight } as Drawing["data"]) : null)),
    [changeSelectedData],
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
    const before = entry.sent;
    entry.sent = { ...before, ...changes };
    record({ type: "style", id, before, after: entry.sent });
    updateDrawing(id, { style: changes })
      .then(() => {
        const current = entries.current.get(id);
        if (current) current.saved = { ...current.saved, ...changes };
      })
      .catch(() => {
        const current = entries.current.get(id);
        if (!current) return;
        current.drawing = { ...current.drawing, style: current.saved };
        current.sent = current.saved;
        current.view.apply(current.drawing, selectedIdRef.current === id);
        if (selectedIdRef.current === id) setSelected(current.drawing);
        history.clear();
        syncHistory();
        setError("Couldn't save that change. Try again.");
      });
  }, [record, history, syncHistory]);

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

      // Only the border's look carries over to new drawings; a rectangle's fill stays its own.
      const { color, width, line } = changes;
      const next = { ...defaultStyleRef.current, ...(color !== undefined ? { color } : {}), ...(width !== undefined ? { width } : {}), ...(line !== undefined ? { line } : {}) };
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
  const palette = useMemo(() => ({ saved: savedColors, remember: rememberColor, clear: forgetColors }), [savedColors, rememberColor, forgetColors]);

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
      history.clear();
      syncHistory();
      setItems([]);
      selectedIdRef.current = null;
      setSelected(null);
      setError(null);
    };
  }, [symbol, seriesRef, addEntry, flushStyle, cancelPending, history, syncHistory]);

  /** Back to the normal view: the price scale fits the candles again, and the time scale returns to its usual spacing. */
  const resetZoom = useCallback(() => {
    seriesRef.current?.priceScale().setAutoScale(true);
    chartRef.current?.timeScale().resetTimeScale();
    setZoomed(false);
  }, [seriesRef, chartRef]);

  // ---- the pointer: place, select, drag ----
  useEffect(() => {
    const container = containerRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!container || !chart || !series) return;

    let drag: Drag | null = null;
    /** The eraser, while the button is down: the drawings swept across so far. They go in one request when it is let go. */
    let erasing: Set<string> | null = null;
    /** The zoom tool, while the button is down: where the box started, and the box drawn over the chart. */
    let zooming: { x: number; y: number; box: HTMLDivElement } | null = null;
    let readout: number | undefined;

    const local = (event: PointerEvent) => {
      const box = container.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    /** Inside the price area: not on the price axis at the right, nor the time axis at the bottom. */
    const inPane = (x: number, y: number) =>
      x >= 0 && y >= 0 && x <= container.clientWidth - chart.priceScale("right").width() && y <= container.clientHeight - chart.timeScale().height();
    const paneBottom = () => container.clientHeight - chart.timeScale().height();
    const setCursor = (cursor: "crosshair" | "ns-resize" | "ew-resize" | "nwse-resize" | "nesw-resize" | "move" | "pointer" | null) => {
      if (cursor) container.dataset.cursor = cursor;
      else delete container.dataset.cursor;
    };
    const threeOf = (drawing: Drawing) => {
      if (!isThreePoint(drawing)) return null;
      const a = pointToScreen(chart, series, getAxis(), drawing.data.a);
      const b = pointToScreen(chart, series, getAxis(), drawing.data.b);
      const c = pointToScreen(chart, series, getAxis(), drawing.data.c);
      return a && b && c ? { a, b, c } : null;
    };
    const endsOf = (drawing: Drawing) => {
      if (!isTwoPoint(drawing)) return null;
      const start = pointToScreen(chart, series, getAxis(), drawing.data.start);
      const end = pointToScreen(chart, series, getAxis(), drawing.data.end);
      return start && end ? { start, end } : null;
    };

    /** What is under the pointer: the closest drawing (or one of its handles) within reach. A selected line's handles win. */
    const hitTest = (x: number, y: number, reach: number, inside = false): { id: string; part: Grab } | null => {
      let best: { id: string; part: Grab; score: number } | null = null;
      const consider = (id: string, part: Grab, distance: number, limit: number, bonus = 0) => {
        if (distance > limit) return;
        const score = distance - bonus;
        if (!best || score < best.score) best = { id, part, score };
      };
      for (const { drawing, view } of entries.current.values()) {
        if (drawing.kind === "horizontal-line") {
          const lineY = series.priceToCoordinate(drawing.data.price);
          if (lineY !== null) consider(drawing.id, "line", Math.abs(lineY - y), reach);
          continue;
        }
        if (drawing.kind === "vertical-line") {
          const lineX = timeToX(chart, getAxis(), drawing.data.time);
          if (lineX !== null) consider(drawing.id, "vline", Math.abs(lineX - x), reach);
          continue;
        }
        if (isBoxKind(drawing.kind) || isThreePoint(drawing) || isPositionDrawing(drawing)) {
          const found = view.hit?.(x, y, reach, inside || drawing.id === selectedIdRef.current, container.clientWidth - chart.priceScale("right").width());
          if (found) consider(drawing.id, found.part, found.distance, reach + 1e4, found.bonus);
          continue;
        }
        const ends = endsOf(drawing);
        if (!ends) continue;
        // Its two points can be grabbed straight away, selected or not: that is how a line is redirected.
        const handle = Math.max(reach, HANDLE_GRAB_PX);
        consider(drawing.id, "start", Math.hypot(x - ends.start.x, y - ends.start.y), handle, 1000);
        consider(drawing.id, "end", Math.hypot(x - ends.end.x, y - ends.end.y), handle, 1000);
        const shaped = view.distance?.(x, y, container.clientWidth - chart.priceScale("right").width());
        consider(drawing.id, "body", shaped ?? distanceToLine(x, y, ends.start.x, ends.start.y, ends.end.x, ends.end.y, TWO_POINT_EXTENSION[drawing.kind]), reach);
      }
      return best ? { id: (best as { id: string }).id, part: (best as { part: Grab }).part } : null;
    };
    const cursorFor = (part: Grab) => {
      switch (part) {
        case "line":
        case "n":
        case "s":
        case "target":
        case "stop":
        case "entry":
          return "ns-resize";
        case "vline":
        case "e":
        case "w":
        case "width":
          return "ew-resize";
        case "nw":
        case "se":
          return "nwse-resize";
        case "ne":
        case "sw":
          return "nesw-resize";
        case "body":
          return "move";
        default:
          return "pointer";
      }
    };
    const toolCursor = () => (toolRef.current === "cursor" ? null : "crosshair");

    /** Marks whatever is under the pointer for erasing (it lights up with its handles). */
    const eraseAt = (x: number, y: number) => {
      if (!erasing || !inPane(x, y)) return;
      const found = hitTest(x, y, GRAB_MOUSE_PX + 2, true);
      if (!found || erasing.has(found.id)) return;
      erasing.add(found.id);
      const entry = entries.current.get(found.id);
      if (entry) entry.view.apply(entry.drawing, false, true);
    };

    /** The dashed box shown while choosing what to zoom into. */
    const makeZoomBox = () => {
      const box = document.createElement("div");
      box.style.cssText = "position:absolute;z-index:5;pointer-events:none;box-sizing:border-box;border:1px dashed rgba(109,165,192,0.95);background:rgba(109,165,192,0.16);";
      container.appendChild(box);
      return box;
    };
    const drawZoomBox = (box: HTMLDivElement, fromX: number, fromY: number, x: number, y: number) => {
      const right = container.clientWidth - chart.priceScale("right").width();
      const cx = Math.min(Math.max(x, 0), right);
      const cy = Math.min(Math.max(y, 0), paneBottom());
      Object.assign(box.style, { left: `${Math.min(fromX, cx)}px`, top: `${Math.min(fromY, cy)}px`, width: `${Math.abs(cx - fromX)}px`, height: `${Math.abs(cy - fromY)}px` });
    };
    /** Zooms the chart into the box between two corners, in time and in price. Too small a box (a stray click) does nothing. */
    const applyZoom = (x0: number, y0: number, x1: number, y1: number) => {
      const right = container.clientWidth - chart.priceScale("right").width();
      const [left, rightEdge] = [Math.min(x0, x1), Math.max(x0, x1)].map((value) => Math.min(Math.max(value, 0), right));
      const [top, bottom] = [Math.min(y0, y1), Math.max(y0, y1)].map((value) => Math.min(Math.max(value, 0), paneBottom()));
      if (rightEdge! - left! < 12 || bottom! - top! < 12) return false;
      const from = chart.timeScale().coordinateToLogical(left as never);
      const to = chart.timeScale().coordinateToLogical(rightEdge as never);
      const high = series.coordinateToPrice(top as never);
      const low = series.coordinateToPrice(bottom as never);
      if (from === null || to === null || high === null || low === null || high <= low) return false;
      chart.timeScale().setVisibleLogicalRange({ from, to });
      series.priceScale().setAutoScale(false);
      series.priceScale().setVisibleRange({ from: low, to: high });
      setZoomed(true);
      setTool("cursor"); // one box per pick, like TradingView
      noteToolUse("zoom");
      return true;
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const { x, y } = local(event);
      if (!inPane(x, y)) return;

      if (toolRef.current === "eraser") {
        event.preventDefault();
        event.stopPropagation();
        select(null);
        setHover(null);
        erasing = new Set();
        chart.applyOptions({ handleScroll: false, handleScale: false });
        container.setPointerCapture(event.pointerId);
        eraseAt(x, y);
        return;
      }

      if (toolRef.current === "zoom") {
        event.preventDefault();
        event.stopPropagation();
        const corner = zoomCornerRef.current;
        if (corner) {
          // The second click of a click-click zoom: zoom into the box between the two corners.
          zoomCornerRef.current = null;
          corner.box.remove();
          applyZoom(corner.x, corner.y, x, y);
          return;
        }
        zooming = { x, y, box: makeZoomBox() };
        chart.applyOptions({ handleScroll: false, handleScale: false });
        container.setPointerCapture(event.pointerId);
        return;
      }

      if (toolRef.current === "horizontal-line") {
        const price = series.coordinateToPrice(y);
        if (price === null || price <= 0) return;
        event.preventDefault();
        event.stopPropagation();
        place({ id: crypto.randomUUID(), symbol: symbolRef.current, kind: "horizontal-line", data: { price: roundPrice(price) }, style: defaultStyleRef.current });
        noteToolUse("horizontal-line");
        if (!stayRef.current) setTool("cursor"); // like TradingView: one line per pick, unless "stay in drawing mode" is on
        return;
      }

      if (toolRef.current === "vertical-line") {
        const time = xToTime(chart, getAxis(), x);
        if (time === null) return;
        event.preventDefault();
        event.stopPropagation();
        place({ id: crypto.randomUUID(), symbol: symbolRef.current, kind: "vertical-line", data: { time }, style: defaultStyleRef.current });
        noteToolUse("vertical-line");
        if (!stayRef.current) setTool("cursor");
        return;
      }

      const placing = toolRef.current;
      if (isMultiClickKind(placing)) {
        const point = screenToPoint(chart, series, getAxis(), x, y);
        if (!point) return;
        event.preventDefault();
        event.stopPropagation();
        const placed = pendingRef.current;
        const last = placed.at(-1);
        const from = last ? pointToScreen(chart, series, getAxis(), last) : null;
        if (from && Math.hypot(from.x - x, from.y - y) < 4) return; // a second click on the same spot adds nothing
        // A position's second click is the stop, which has to be on the losing side of the entry.
        if ((placing === "long-position" || placing === "short-position") && placed[0] && !isOrdered(sideOf(placing), placed[0].price, point.price, placing === "long-position" ? Infinity : 0)) return;
        if (placed.length + 1 < clicksFor(placing)) {
          addPending(point, placing); // not the last click: the drawing so far stays, and follows the pointer
          return;
        }
        cancelPending();
        place(buildDrawing(placing, [...placed, point], { id: crypto.randomUUID(), symbol: symbolRef.current, style: defaultStyleRef.current }, false, getAxis().barSeconds));
        noteToolUse(placing);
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
      setHover(null);
      select(grabbed.id);
      drag = {
        id: grabbed.id,
        part: grabbed.part,
        startX: x,
        startY: y,
        startLineY: entry.drawing.kind === "horizontal-line" ? (series.priceToCoordinate(entry.drawing.data.price) ?? y) : y,
        startLineX: entry.drawing.kind === "vertical-line" ? (timeToX(chart, getAxis(), entry.drawing.data.time) ?? x) : x,
        startEnds: endsOf(entry.drawing),
        startThree: isThreePoint(entry.drawing) ? threeOf(entry.drawing) : null,
        startData: entry.drawing.data,
        moved: false,
      };
      chart.applyOptions({ handleScroll: false, handleScale: false });
      container.setPointerCapture(event.pointerId);
      setCursor(cursorFor(grabbed.part));
    };

    const onMove = (event: PointerEvent) => {
      const { x, y } = local(event);
      if (erasing) return eraseAt(x, y);
      if (zooming) return drawZoomBox(zooming.box, zooming.x, zooming.y, x, y);
      if (zoomCornerRef.current && toolRef.current === "zoom") return drawZoomBox(zoomCornerRef.current.box, zoomCornerRef.current.x, zoomCornerRef.current.y, x, y);
      if (!drag && toolRef.current === "eraser") {
        const over = inPane(x, y) ? hitTest(x, y, GRAB_MOUSE_PX + 2, true) : null;
        setHover(over ? over.id : null);
        return setCursor(over ? "pointer" : null);
      }
      if (!drag) {
        if (isMultiClickKind(toolRef.current) && pendingRef.current.length > 0) {
          const point = screenToPoint(chart, series, getAxis(), x, y);
          if (point) showPreview(point);
        }
        if (toolRef.current !== "cursor") {
          setHover(null);
          return setCursor("crosshair");
        }
        const over = inPane(x, y) ? hitTest(x, y, GRAB_MOUSE_PX) : null;
        setHover(over && over.part !== "line" && over.part !== "vline" ? over.id : null);
        return setCursor(over ? cursorFor(over.part) : toolCursor());
      }

      const entry = entries.current.get(drag.id);
      if (!entry) return;
      const clampedY = Math.min(Math.max(y, 0), paneBottom());
      let data: Drawing["data"] | null = null;

      if (drag.part === "line") {
        const price = series.coordinateToPrice(Math.min(Math.max(drag.startLineY + (y - drag.startY), 0), paneBottom()));
        if (price !== null && price > 0) data = { price: roundPrice(price) };
      } else if (drag.part === "vline") {
        const time = xToTime(chart, getAxis(), drag.startLineX + (x - drag.startX));
        if (time !== null) data = { time };
      } else if (isPositionDrawing(entry.drawing) && (isPositionPart(drag.part) || drag.part === "body")) {
        const current = entry.drawing.data;
        const side = sideOf(entry.drawing.kind);
        const price = series.coordinateToPrice(clampedY);
        if (drag.part === "target" && price !== null) data = { ...current, targetPrice: clampTarget(side, current.entry.price, round(price)) };
        else if (drag.part === "stop" && price !== null) data = { ...current, stopPrice: clampStop(side, current.entry.price, round(price)) };
        else if (drag.part === "entry" && price !== null) data = { ...current, entry: { ...current.entry, price: clampEntry(current.stopPrice, current.targetPrice, round(price)) } };
        else if (drag.part === "width") {
          const time = xToTime(chart, getAxis(), x);
          if (time !== null && time > current.entry.time) data = { ...current, endTime: time };
        } else if (drag.part === "body") {
          // Everything moves together: the box sideways in time, the three prices up or down by the same amount.
          const start = drag.startData as typeof current;
          const was = series.coordinateToPrice(drag.startY);
          const entryX = timeToX(chart, getAxis(), start.entry.time);
          const endX = timeToX(chart, getAxis(), start.endTime);
          const moved = x - drag.startX;
          const entryTime = entryX === null ? null : xToTime(chart, getAxis(), entryX + moved);
          const endTime = endX === null ? null : xToTime(chart, getAxis(), endX + moved);
          if (price !== null && was !== null && entryTime !== null && endTime !== null && endTime > entryTime) {
            const shift = price - was;
            const nudge = (value: number) => Math.max(round(value + shift), priceTick());
            data = { entry: { time: entryTime, price: nudge(start.entry.price) }, stopPrice: nudge(start.stopPrice), targetPrice: nudge(start.targetPrice), endTime };
          }
        }
      } else if (isThreePoint(entry.drawing) && drag.startThree) {
        // Redirecting: one of the three points follows the pointer. Moving: all three keep their places relative to each other.
        const current = entry.drawing.data;
        if (isExtensionPoint(drag.part)) {
          const point = screenToPoint(chart, series, getAxis(), x, clampedY);
          if (point) data = { ...current, [drag.part]: point };
        } else {
          const dx = x - drag.startX;
          const dy = clampedY - drag.startY;
          const [a, b, c] = (["a", "b", "c"] as const).map((name) => screenToPoint(chart, series, getAxis(), drag!.startThree![name].x + dx, drag!.startThree![name].y + dy));
          if (a && b && c) data = { ...current, a, b, c };
        }
      } else if (drag.startEnds && isBoxKind(entry.drawing.kind) && isRectPart(drag.part) && drag.part !== "body") {
        // Resizing: the sides being dragged follow the pointer, the others stay where they were.
        const first = drag.startEnds;
        let left = Math.min(first.start.x, first.end.x);
        let right = Math.max(first.start.x, first.end.x);
        let top = Math.min(first.start.y, first.end.y);
        let bottom = Math.max(first.start.y, first.end.y);
        if (drag.part.includes("w")) left = x;
        if (drag.part.includes("e")) right = x;
        if (drag.part.includes("n")) top = clampedY;
        if (drag.part.includes("s")) bottom = clampedY;
        const a = screenToPoint(chart, series, getAxis(), Math.min(left, right), Math.min(top, bottom));
        const b = screenToPoint(chart, series, getAxis(), Math.max(left, right), Math.max(top, bottom));
        if (a && b) data = { ...entry.drawing.data, start: a, end: b };
      } else if (drag.startEnds && isTwoPoint(entry.drawing)) {
        const current = entry.drawing.data;
        if (drag.part === "start" || drag.part === "end") {
          const point = screenToPoint(chart, series, getAxis(), x, clampedY);
          if (point) data = drag.part === "start" ? { ...current, start: point } : { ...current, end: point };
        } else {
          const dx = x - drag.startX;
          const dy = Math.min(Math.max(y, 0), paneBottom()) - drag.startY;
          const start = screenToPoint(chart, series, getAxis(), drag.startEnds.start.x + dx, drag.startEnds.start.y + dy);
          const end = screenToPoint(chart, series, getAxis(), drag.startEnds.end.x + dx, drag.startEnds.end.y + dy);
          if (start && end) data = { ...current, start, end };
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
      if (erasing) {
        const marked = [...erasing];
        erasing = null;
        chart.applyOptions({ handleScroll: true, handleScale: true });
        if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
        for (const id of marked) {
          const entry = entries.current.get(id);
          if (entry) entry.view.apply(entry.drawing, false, false);
        }
        removeMany(marked); // one request, and one step to undo, however many were swept
        if (marked.length) noteToolUse("eraser");
        return;
      }
      if (zooming) {
        const done = zooming;
        zooming = null;
        chart.applyOptions({ handleScroll: true, handleScale: true });
        if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
        const { x, y } = local(event);
        if (Math.abs(x - done.x) < 12 && Math.abs(y - done.y) < 12) {
          // A click, not a drag: that was the first corner. The box now follows the pointer until the second click.
          zoomCornerRef.current = { x: done.x, y: done.y, box: done.box };
          drawZoomBox(done.box, done.x, done.y, x, y);
          return;
        }
        done.box.remove();
        applyZoom(done.x, done.y, x, y);
        return;
      }
      if (!drag) return;
      const done = drag;
      drag = null;
      chart.applyOptions({ handleScroll: true, handleScale: true });
      if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
      setCursor(toolCursor());

      const entry = entries.current.get(done.id);
      if (!done.moved || !entry) return;
      syncItems();
      record({ type: "data", id: done.id, before: done.startData, after: entry.drawing.data });
      updateDrawing(done.id, { data: entry.drawing.data }).catch(() => {
        setData(done.id, done.startData); // not saved: back where it was
        history.clear();
        syncHistory();
        setError("Couldn't save that move. Try again.");
      });
    };

    container.addEventListener("pointerdown", onDown, { capture: true });
    const onLeave = () => setHover(null);
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerleave", onLeave);
    container.addEventListener("pointerup", finish);
    container.addEventListener("pointercancel", finish);
    return () => {
      container.removeEventListener("pointerdown", onDown, { capture: true });
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      container.removeEventListener("pointerup", finish);
      container.removeEventListener("pointercancel", finish);
      window.cancelAnimationFrame(readout ?? 0);
      zooming?.box.remove();
      delete container.dataset.cursor;
      chart.applyOptions({ handleScroll: true, handleScale: true });
    };
  }, [containerRef, chartRef, seriesRef, getAxis, place, select, setTool, setData, syncItems, addPending, showPreview, cancelPending, record, history, syncHistory, setHover, removeMany]);

  // The cursor follows the active tool.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (tool !== "cursor" && tool !== "eraser") container.dataset.cursor = "crosshair";
    else if (container.dataset.cursor === "crosshair") delete container.dataset.cursor;
  }, [tool, containerRef]);

  // ---- undo and redo ----
  const applyAction = useCallback(
    (action: Action, direction: "undo" | "redo") => {
      const undoing = direction === "undo";
      const failed = () => {
        setError("Couldn't do that. Your drawings were reloaded from your account.");
        resync();
      };
      switch (action.type) {
        case "create": {
          const id = action.drawing.id;
          if (undoing) {
            const entry = entries.current.get(id);
            if (!entry) return;
            action.drawing = entry.drawing; // as it is now, so redo brings back this look
            clearTimeout(entry.timer);
            dropEntry(id);
            deleteDrawing(id).catch(failed);
          } else {
            addEntry(action.drawing);
            select(id);
            createDrawing(action.drawing).catch(failed);
          }
          return;
        }
        case "delete": {
          if (undoing) {
            for (const drawing of action.drawings) addEntry(drawing);
            select(action.drawings.length === 1 ? action.drawings[0]!.id : null);
            restoreDrawings(action.drawings).catch(failed);
          } else {
            const present = action.drawings.flatMap((drawing) => entries.current.get(drawing.id)?.drawing ?? []);
            if (present.length === 0) return;
            action.drawings = present;
            for (const drawing of present) dropEntry(drawing.id);
            deleteDrawings(present.map((drawing) => drawing.id)).catch(failed);
          }
          return;
        }
        case "data": {
          const target = undoing ? action.before : action.after;
          const look = undoing ? action.styleBefore : action.styleAfter;
          if (!entries.current.has(action.id)) return;
          setData(action.id, target);
          if (look) setStyleLocal(action.id, look);
          select(action.id);
          updateDrawing(action.id, look ? { data: target, style: look } : { data: target }).catch(failed);
          return;
        }
        case "style": {
          const entry = entries.current.get(action.id);
          if (!entry) return;
          const target = undoing ? action.before : action.after;
          clearTimeout(entry.timer);
          entry.pending = undefined;
          entry.drawing = { ...entry.drawing, style: target };
          entry.saved = target;
          entry.sent = target;
          select(action.id);
          entry.view.apply(entry.drawing, true);
          setSelected(entry.drawing);
          syncItems();
          updateDrawing(action.id, { style: target }).catch(failed);
        }
      }
    },
    [addEntry, dropEntry, select, setData, setStyleLocal, syncItems, resync],
  );

  const step = useCallback(
    (direction: "undo" | "redo") => {
      cancelPending();
      for (const id of entries.current.keys()) flushStyle(id); // a colour still being picked counts as a change of its own
      const action = direction === "undo" ? history.takeUndo() : history.takeRedo();
      syncHistory();
      if (action) applyAction(action, direction);
    },
    [cancelPending, flushStyle, history, syncHistory, applyAction],
  );
  const undo = useCallback(() => step("undo"), [step]);
  const redo = useCallback(() => step("redo"), [step]);

  // ---- the keyboard ----
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isTyping(event.target) || event.altKey) return;
      if (event.metaKey || event.ctrlKey) {
        const key = event.key.toLowerCase();
        if (key === "z" && !event.shiftKey) undo();
        else if (key === "y" || (key === "z" && event.shiftKey)) redo();
        else return;
        event.preventDefault();
        return;
      }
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
  }, [removeSelected, select, setTool, undo, redo]);

  return {
    tool,
    setTool,
    selected,
    restyle,
    items,
    removeMany,
    select,
    removeSelected,
    setSelectedLevels,
    setSelectedExtendRight,
    setSelectedBias,
    setSelectedClockwise,
    setSelectedPosition,
    zoomed,
    resetZoom,
    undo,
    redo,
    canUndo,
    canRedo,
    error,
    clearError: () => setError(null),
    stay,
    toggleStay,
    defaultStyle,
    palette,
    changeDefault,
    place,
  };
}
