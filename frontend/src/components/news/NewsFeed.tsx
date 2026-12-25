"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CURRENCY_FILTERS, newsResponseSchema, type NewsItem, type NewsResponse } from "@/lib/news";
import { NewsCard } from "./NewsCard";
import styles from "./news.module.css";

const PAGE = 20;
const SEARCH_DELAY_MS = 350;

type State = { status: "ready" | "loading" | "error"; items: NewsItem[]; hasMore: boolean };

/** Headlines with filters (currency, source, search) and "load more". The first page comes from the server; the rest from /api/news. */
export function NewsFeed({ initial, sources }: { initial: NewsResponse; sources: { id: string; label: string }[] }) {
  const [currency, setCurrency] = useState("");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<State>({ status: "ready", items: initial.items, hasMore: initial.hasMore });
  const [now, setNow] = useState(() => Date.now());
  const first = useRef(true);
  const request = useRef(0);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(typed.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const load = useCallback(
    async (before?: number) => {
      const id = ++request.current;
      const params = new URLSearchParams({ limit: String(PAGE) });
      if (currency) params.set("currency", currency);
      if (source) params.set("source", source);
      if (query) params.set("q", query);
      if (before !== undefined) params.set("before", String(before));
      setState((current) => ({ ...current, status: "loading" }));
      try {
        const response = await fetch(`/api/news?${params}`, { cache: "no-store" });
        const parsed = response.ok ? newsResponseSchema.safeParse(await response.json()) : null;
        if (id !== request.current) return; // a newer filter was chosen meanwhile
        if (!parsed?.success) throw new Error("bad reply");
        setNow(Date.now());
        setState((current) => ({ status: "ready", items: before === undefined ? parsed.data.items : [...current.items, ...parsed.data.items], hasMore: parsed.data.hasMore }));
      } catch {
        if (id === request.current) setState((current) => ({ ...current, status: "error" }));
      }
    },
    [currency, source, query],
  );

  // A new filter or search starts again from the newest. The first render already has the newest, so it is not asked for twice.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void load();
  }, [load]);

  const last = state.items.at(-1);

  return (
    <div>
      <div className={styles.filters}>
        <div className={styles.chips} role="group" aria-label="Currency">
          {CURRENCY_FILTERS.map((filter) => (
            <button key={filter.code || "all"} type="button" className={styles.chip} aria-pressed={currency === filter.code} onClick={() => setCurrency(filter.code)}>
              {filter.label}
            </button>
          ))}
        </div>
        <div className={styles.searchRow}>
          <input className={styles.search} type="search" aria-label="Search headlines" placeholder="Search headlines" maxLength={60} value={typed} onChange={(event) => setTyped(event.target.value)} />
          <select className={styles.select} aria-label="Source" value={source} onChange={(event) => setSource(event.target.value)}>
            <option value="">All sources</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {state.items.length === 0 && state.status !== "loading" ? (
        <p className={styles.empty}>{state.status === "error" ? "News could not be loaded. Try again in a moment." : "No headlines match."}</p>
      ) : (
        <div className={styles.cards}>
          {state.items.map((item) => (
            <NewsCard key={item.id} item={item} now={now} />
          ))}
        </div>
      )}

      {state.status === "loading" ? (
        <p className={styles.status} role="status">
          Loading…
        </p>
      ) : null}
      {state.status === "error" && state.items.length > 0 ? (
        <p className={styles.status} role="alert">
          News could not be loaded. Try again in a moment.
        </p>
      ) : null}
      {state.hasMore && last && state.status !== "loading" ? (
        <button type="button" className={`button ${styles.more}`} onClick={() => void load(last.publishedAt)}>
          Load more
        </button>
      ) : null}
    </div>
  );
}
