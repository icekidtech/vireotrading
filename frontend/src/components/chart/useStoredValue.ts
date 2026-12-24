"use client";

import { useCallback, useSyncExternalStore } from "react";

/** A text value kept in the browser (on this device only), read the same way on the server and when the page first loads. */
export function useStoredValue(key: string): [string | null, (value: string) => void] {
  const event = `vt-stored:${key}`;
  const subscribe = useCallback(
    (notify: () => void) => {
      window.addEventListener("storage", notify);
      window.addEventListener(event, notify);
      return () => {
        window.removeEventListener("storage", notify);
        window.removeEventListener(event, notify);
      };
    },
    [event],
  );
  const read = useCallback(() => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null; // storage blocked: the value just is not remembered
    }
  }, [key]);
  const value = useSyncExternalStore(subscribe, read, () => null);
  const write = useCallback(
    (next: string) => {
      try {
        window.localStorage.setItem(key, next);
      } catch {
        /* not remembered */
      }
      window.dispatchEvent(new Event(event));
    },
    [key, event],
  );
  return [value, write];
}
