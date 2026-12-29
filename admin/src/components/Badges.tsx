"use client";

import { createContext, useContext, useEffect, useState } from "react";

/** How many things are waiting, by the page they are on: { "/support": 2, "/feedback": 1, "/contacts": 0 }. */
export type Counts = Record<string, number>;

const POLL_MS = 15_000;
const BadgeContext = createContext<Counts>({});

/** The number to show on a menu link (0 shows nothing). */
export const useBadge = (href: string): number => useContext(BadgeContext)[href] ?? 0;
export const useBadges = (): Counts => useContext(BadgeContext);

/**
 * Keeps the numbers on the menu current. They arrive with the page, but moving around inside the dashboard does not reload the menu, so
 * on their own they would go stale (a new feedback message would not show until a full reload). Every 15 seconds while the tab is on
 * screen, and the moment it comes back to the front, the page asks again; the key on this component (set by the layout from the
 * numbers it just fetched) also starts it over whenever the server sends newer ones.
 */
export function BadgesProvider({ initial, children }: { initial: Counts; children: React.ReactNode }) {
  const [counts, setCounts] = useState(initial);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    async function look() {
      if (busy || stopped || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const response = await fetch("/api/badges", { cache: "no-store" });
        if (!response.ok || stopped) return;
        const fresh = (await response.json()) as Counts;
        setCounts((current) => (Object.keys(fresh).every((key) => current[key] === fresh[key]) ? current : { ...current, ...fresh }));
      } catch {
        // Offline for a moment: the next look tries again.
      } finally {
        busy = false;
      }
    }
    const timer = setInterval(look, POLL_MS);
    const visible = () => void look();
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  return <BadgeContext value={counts}>{children}</BadgeContext>;
}
