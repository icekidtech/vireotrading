"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveToolPrefsAction } from "@/app/(app)/chart/actions";
import type { ToolPrefs } from "@/lib/tool-groups";

/** Changes are sent once the person pauses, so a few quick clicks are one save. */
const SAVE_AFTER_MS = 400;

/**
 * The tools pinned to the rail and the tool each group shows: kept on the account, so they follow the person to any
 * device. A change shows at once and is saved after a short pause; if saving fails, it goes back and a message says so.
 */
export function useToolPrefs(initial: ToolPrefs) {
  const [prefs, setPrefs] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const saved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(initial);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const sending = latest.current;
    saveToolPrefsAction(sending)
      .then((ok) => {
        if (!ok) throw new Error("not saved");
        saved.current = sending;
      })
      .catch(() => {
        latest.current = saved.current;
        setPrefs(saved.current);
        setError("Couldn't save your tool choices. Try again.");
      });
  }, []);

  const change = useCallback(
    (next: ToolPrefs) => {
      latest.current = next;
      setPrefs(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_AFTER_MS);
    },
    [flush],
  );

  // A change still waiting to be sent when the page is left is sent then.
  useEffect(
    () => () => {
      if (timer.current !== undefined) flush();
    },
    [flush],
  );

  return { prefs, change, error, clearError: () => setError(null) };
}
