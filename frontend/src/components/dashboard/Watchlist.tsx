"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveWatchlistAction } from "@/app/(app)/dashboard/actions";
import type { MarketSymbol } from "@/lib/market";
import { filterMarkets } from "@/lib/market-search";
import { directionOf, formatChange, formatLast, formatPercent, groupWatchlist, MAX_WATCHLIST, priceNote, quotesResponseSchema, type Quote } from "@/lib/watchlist";
import styles from "./watchlist.module.css";

const POLL_MS = 5000;
const FLASH_MS = 700;

/**
 * The user's markets with price, change and change %, in sections by kind. Prices come from our server every few
 * seconds (live where the data plan streams them); the list is saved to the account.
 */
export function Watchlist({ symbols, initialIds, initialQuotes }: { symbols: MarketSymbol[]; initialIds: string[]; initialQuotes: Quote[] }) {
  const [ids, setIds] = useState(initialIds);
  const [quotes, setQuotes] = useState<Record<string, Quote>>(() => Object.fromEntries(initialQuotes.map((q) => [q.symbol, q])));
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [flash, setFlash] = useState<Record<string, { dir: "up" | "down"; n: number }>>({});
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState("");
  const [offline, setOffline] = useState(false);
  const lastPrices = useRef<Record<string, number | null>>(Object.fromEntries(initialQuotes.map((q) => [q.symbol, q.last])));
  const root = useRef<HTMLElement>(null);
  const flashCount = useRef(0);

  const groups = useMemo(() => groupWatchlist(ids, symbols), [ids, symbols]);
  const idsKey = ids.join(",");

  const poll = useCallback(async (list: string) => {
    if (!list) return;
    try {
      const response = await fetch(`/api/market/quotes?symbols=${encodeURIComponent(list)}`, { cache: "no-store" });
      const parsed = response.ok ? quotesResponseSchema.safeParse(await response.json()) : null;
      if (!parsed?.success) throw new Error("bad reply");
      const next: Record<string, Quote> = {};
      const flashes: Record<string, { dir: "up" | "down"; n: number }> = {};
      for (const quote of parsed.data.quotes) {
        next[quote.symbol] = quote;
        const before = lastPrices.current[quote.symbol];
        if (before !== undefined && before !== null && quote.last !== null && quote.last !== before) flashes[quote.symbol] = { dir: quote.last > before ? "up" : "down", n: ++flashCount.current };
        lastPrices.current[quote.symbol] = quote.last;
      }
      setQuotes((current) => ({ ...current, ...next }));
      setOffline(false);
      if (Object.keys(flashes).length > 0) {
        setFlash((current) => ({ ...current, ...flashes }));
        window.setTimeout(() => setFlash((current) => Object.fromEntries(Object.entries(current).filter(([id, f]) => flashes[id]?.n !== f.n))), FLASH_MS);
      }
    } catch {
      setOffline(true);
    }
  }, []);

  // The first prices came with the page; after that, ask every few seconds while the page is in view.
  useEffect(() => {
    if (!idsKey) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void poll(idsKey);
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void poll(idsKey);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [idsKey, poll]);

  // Close the add box on a click outside it or Escape.
  useEffect(() => {
    if (!adding) return;
    const onDown = (event: PointerEvent) => {
      if (!root.current?.querySelector(`.${styles.addBox}`)?.contains(event.target as Node) && !(event.target as HTMLElement).closest(`.${styles.addButton}`)) setAdding(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setAdding(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [adding]);

  async function change(next: string[]) {
    const before = ids;
    setIds(next);
    setProblem("");
    void poll(next.join(",")); // prices for a market just added, without waiting for the next round
    const saved = await saveWatchlistAction(next);
    if (!saved) {
      setIds(before);
      setProblem("The change could not be saved. Try again.");
    }
  }

  const candidates = useMemo(() => filterMarkets(symbols.filter((s) => !ids.includes(s.id)), query, "all").slice(0, 40), [symbols, ids, query]);

  return (
    <section ref={root} className={styles.panel} aria-labelledby="watchlist-title">
      <header className={styles.head}>
        <h2 id="watchlist-title">Watchlist</h2>
        <span className={styles.count}>{ids.length}</span>
        <button type="button" className={styles.addButton} aria-label="Add a market to the watchlist" aria-expanded={adding} disabled={ids.length >= MAX_WATCHLIST} title={ids.length >= MAX_WATCHLIST ? `The watchlist holds ${MAX_WATCHLIST} markets` : "Add a market"} onClick={() => setAdding((on) => !on)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </header>

      {adding ? (
        <div className={styles.addBox}>
          <input className={styles.addSearch} type="search" autoFocus aria-label="Search markets to add" placeholder="Search markets, e.g. eur, solana" maxLength={40} value={query} onChange={(event) => setQuery(event.target.value)} />
          <ul className={styles.addList}>
            {candidates.map((market) => (
              <li key={market.id}>
                <button
                  type="button"
                  onClick={() => {
                    void change([...ids, market.id]);
                    setQuery("");
                  }}
                >
                  <strong>{market.id}</strong>
                  <span>{market.name}</span>
                </button>
              </li>
            ))}
            {candidates.length === 0 ? <li className={styles.none}>{query ? "No market matches." : "Every market is on your list."}</li> : null}
          </ul>
        </div>
      ) : null}

      <div className={styles.columns} aria-hidden="true">
        <span>Symbol</span>
        <span>Last</span>
        <span>Chg</span>
        <span>Chg%</span>
      </div>

      <div className={styles.scroll}>
        {groups.length === 0 ? (
          <p className={styles.empty}>Your watchlist is empty. Use + to add the markets you follow.</p>
        ) : (
          groups.map((group) => (
            <div key={group.category}>
              <button type="button" className={styles.groupHead} aria-expanded={!collapsed[group.category]} onClick={() => setCollapsed((c) => ({ ...c, [group.category]: !c[group.category] }))}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-open={!collapsed[group.category]}>
                  <path d="m6 9 6 6 6-6" />
                </svg>
                {group.label}
              </button>
              {collapsed[group.category] ? null : (
                <ul className={styles.rows}>
                  {group.markets.map((market) => {
                    const quote = quotes[market.id];
                    const direction = directionOf(quote?.change ?? null);
                    const flashing = flash[market.id];
                    return (
                      <li key={market.id} className={styles.row}>
                        <Link href={`/chart?market=${market.id}`} className={styles.rowLink} title={`${market.name}: ${priceNote(quote)}`}>
                          <span className={styles.symbol}>
                            <span className={styles.dot} data-live={quote?.live ? "true" : "false"} data-closed={quote && !quote.open ? "true" : "false"} aria-hidden="true" />
                            <span>
                              <strong>{market.id}</strong>
                              <small>{market.name}</small>
                            </span>
                          </span>
                          <span key={flashing?.n ?? 0} className={styles.last} data-flash={flashing?.dir}>
                            {formatLast(quote?.last ?? null, market.decimals)}
                          </span>
                          <span className={styles.change} data-dir={direction}>
                            {formatChange(quote?.change ?? null, market.decimals)}
                          </span>
                          <span className={styles.change} data-dir={direction}>
                            {formatPercent(quote?.changePercent ?? null)}
                          </span>
                          <span className="visually-hidden">{priceNote(quote)}</span>
                        </Link>
                        <button type="button" className={styles.remove} aria-label={`Remove ${market.id} from the watchlist`} title="Remove" onClick={() => void change(ids.filter((id) => id !== market.id))}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                            <path d="M6 6l12 12M18 6 6 18" />
                          </svg>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))
        )}
      </div>

      <footer className={styles.foot}>
        {problem ? (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        ) : null}
        {offline ? <p className={styles.problem}>Prices could not be refreshed. Trying again…</p> : null}
        <p>
          <span className={styles.dot} data-live="true" aria-hidden="true" /> Live &nbsp;
          <span className={styles.dot} data-live="false" aria-hidden="true" /> Updates every few minutes. Prices are for information only.
        </p>
      </footer>
    </section>
  );
}
