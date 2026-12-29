"use client";

import { useEffect } from "react";

/** How long the page can sit untouched before the scene freezes. */
const IDLE_MS = 45_000;

type Hints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };

/**
 * Keeps the sign-in scene from costing anything it should not. It freezes while the tab is hidden and after 45 seconds without a touch,
 * mouse move or key (and starts again on the next one), and on weak devices (two or fewer processor cores, 2 GB of memory or less, or
 * data saving switched on) it is shown standing still. Renders nothing; it only sets `data-motion` on the page, which the stylesheet reads.
 */
export function SceneMotion() {
  useEffect(() => {
    const root = document.documentElement;
    const hints = navigator as Hints;
    const weak = (hints.hardwareConcurrency ?? 8) <= 2 || (hints.deviceMemory ?? 8) <= 2 || hints.connection?.saveData === true;
    if (weak) {
      root.dataset.motion = "still";
      return () => {
        delete root.dataset.motion;
      };
    }

    let idle: ReturnType<typeof setTimeout>;
    const run = () => {
      clearTimeout(idle);
      if (document.hidden) return;
      delete root.dataset.motion;
      idle = setTimeout(() => (root.dataset.motion = "paused"), IDLE_MS);
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearTimeout(idle);
        root.dataset.motion = "paused";
      } else run();
    };
    // Only the first move in each second restarts the clock: no work on every pixel of mouse movement.
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last < 1000) return;
      last = now;
      run();
    };

    run();
    document.addEventListener("visibilitychange", onVisibility);
    for (const event of ["pointermove", "pointerdown", "keydown", "touchstart"]) window.addEventListener(event, onActivity, { passive: true });
    return () => {
      clearTimeout(idle);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const event of ["pointermove", "pointerdown", "keydown", "touchstart"]) window.removeEventListener(event, onActivity);
      delete root.dataset.motion;
    };
  }, []);
  return null;
}
