"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { describe, TONE } from "@/lib/activity";
import { clock } from "@/lib/format";
import type { LiveEvent } from "@/lib/types";

const POLL_MS = 10_000;
/** Between one new line appearing and the next, when several arrive together. */
const REVEAL_MS = 450;
/** How long a new line stays lit. */
const FLASH_MS = 2_500;
/** After a long absence this many lines or more arrive at once, and one-by-one would take too long: they are simply added. */
const QUEUE_LIMIT = 12;
/** The most lines kept on the page; older ones drop off the bottom. */
const KEEP = 50;

/**
 * What accounts are doing, as it happens. The latest events arrive with the page and stay: nothing ever clears the list. Every 10
 * seconds, while the tab is on screen, the page asks for anything newer (the question carries only the newest time it knows), and each new
 * event slides in at the top one at a time, pushing the older ones down until they fall off the bottom. When the tab comes back to the
 * front it asks at once, so it catches up.
 */
export function LiveActivity({ initial, canOpenUsers }: { initial: LiveEvent[]; canOpenUsers: boolean }) {
  const [events, setEvents] = useState(initial);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [offline, setOffline] = useState(false);
  const newest = useRef(initial[0]?.createdAt);
  const seen = useRef(new Set(initial.map((event) => event.id)));
  const queue = useRef<LiveEvent[]>([]);
  const revealing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const unlight = (id: string) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        setFresh((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }, FLASH_MS);
      timers.add(timer);
    };

    /** Shows the waiting events one at a time, oldest first, so each one lands on top of the last. */
    function reveal() {
      if (stopped || !queue.current.length) {
        revealing.current = undefined;
        return;
      }
      if (queue.current.length >= QUEUE_LIMIT) {
        const all = queue.current.splice(0).reverse();
        setEvents((current) => [...all, ...current].slice(0, KEEP));
        revealing.current = undefined;
        return;
      }
      const next = queue.current.shift()!;
      setEvents((current) => [next, ...current].slice(0, KEEP));
      setFresh((current) => new Set(current).add(next.id));
      unlight(next.id);
      revealing.current = setTimeout(reveal, REVEAL_MS);
    }

    async function poll() {
      if (busy || stopped || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const response = await fetch(newest.current ? `/api/live?after=${encodeURIComponent(newest.current)}` : "/api/live", { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const { events: latest } = (await response.json()) as { events: LiveEvent[] };
        if (stopped) return;
        setOffline(false);
        // The answer is newest first; the ones not shown yet go in the queue oldest first.
        const unseen = latest.filter((event) => !seen.current.has(event.id)).reverse();
        if (!unseen.length) return;
        for (const event of unseen) seen.current.add(event.id);
        newest.current = unseen[unseen.length - 1]!.createdAt;
        queue.current.push(...unseen);
        if (revealing.current === undefined) reveal();
      } catch {
        // Offline for a moment, or signed out: say so, and the next ask tries again.
        if (!stopped) setOffline(true);
      } finally {
        busy = false;
      }
    }

    void poll();
    const timer = setInterval(poll, POLL_MS);
    const onVisible = () => void poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(revealing.current);
      revealing.current = undefined;
      for (const pending of timers) clearTimeout(pending);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <section className="card live" aria-labelledby="live-title">
      <div className="head">
        <h2 id="live-title">Live activity</h2>
        <span className={offline ? "livetag off" : "livetag"}>{offline ? "Reconnecting…" : "Live · updates every 10 seconds"}</span>
      </div>
      {events.length ? (
        <ul className="feed">
          {events.map((event) => {
            const { who, what } = describe(event);
            return (
              <li key={event.id} className={fresh.has(event.id) ? "fresh" : undefined}>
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
