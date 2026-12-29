"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { describe, TONE } from "@/lib/activity";
import { clock } from "@/lib/format";
import type { LiveEvent } from "@/lib/types";

const POLL_MS = 10_000;
/** Without a touch or a key for this long, the page stops asking. */
const IDLE_MS = 10 * 60_000;
const KEEP = 60;

/**
 * What accounts are doing, as it happens. The newest events arrive with the page, then the page asks for anything newer every
 * 10 seconds while it is on screen and in use (not in a hidden tab, and not after 10 idle minutes). Each ask only carries what is new.
 */
export function LiveActivity({ initial, canOpenUsers }: { initial: LiveEvent[]; canOpenUsers: boolean }) {
  const [events, setEvents] = useState(initial);
  const [paused, setPaused] = useState(false);
  const newest = useRef(initial[0]?.createdAt);
  const lastTouch = useRef(0);

  useEffect(() => {
    lastTouch.current = Date.now();
    let stopped = false;
    let busy = false;

    async function poll() {
      if (busy || stopped || document.visibilityState !== "visible") return;
      if (Date.now() - lastTouch.current > IDLE_MS) return setPaused(true);
      setPaused(false);
      busy = true;
      try {
        const response = await fetch(newest.current ? `/api/live?after=${encodeURIComponent(newest.current)}` : "/api/live", { cache: "no-store" });
        if (!response.ok) return;
        const { events: fresh } = (await response.json()) as { events: LiveEvent[] };
        if (!fresh.length || stopped) return;
        setEvents((current) => {
          const known = new Set(current.map((event) => event.id));
          const added = fresh.filter((event) => !known.has(event.id));
          if (!added.length) return current;
          newest.current = added[0]!.createdAt > (current[0]?.createdAt ?? "") ? added[0]!.createdAt : current[0]!.createdAt;
          return [...added, ...current].slice(0, KEEP);
        });
      } catch {
        // Offline for a moment: the next ask tries again.
      } finally {
        busy = false;
      }
    }

    const timer = window.setInterval(poll, POLL_MS);
    const touch = () => {
      const wasIdle = Date.now() - lastTouch.current > IDLE_MS;
      lastTouch.current = Date.now();
      if (wasIdle) void poll();
    };
    const visible = () => document.visibilityState === "visible" && void poll();
    for (const name of ["pointerdown", "keydown", "scroll"]) window.addEventListener(name, touch, { passive: true });
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      for (const name of ["pointerdown", "keydown", "scroll"]) window.removeEventListener(name, touch);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  return (
    <section className="card live" aria-labelledby="live-title">
      <div className="head">
        <h2 id="live-title">Live activity</h2>
        <span className={paused ? "livetag off" : "livetag"}>{paused ? "Paused: touch the page to resume" : "Live · updates every 10 seconds"}</span>
      </div>
      {events.length ? (
        <ul className="feed" aria-live="off">
          {events.map((event) => {
            const { who, what } = describe(event);
            return (
              <li key={event.id}>
                <span className={`dot ${TONE[event.kind] ?? "plain"}`} aria-hidden="true" />
                <span className="line">
                  {canOpenUsers && event.userId ? <Link href={`/users/${event.userId}`}>{who}</Link> : <strong>{who}</strong>} {what}
                </span>
                <time dateTime={event.createdAt}>{clock(event.createdAt)}</time>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted">Nothing yet. What accounts do will appear here as it happens.</p>
      )}
    </section>
  );
}
