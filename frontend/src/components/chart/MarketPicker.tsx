"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { MarketSymbol } from "@/lib/market";
import { filterMarkets, MARKET_CATEGORIES } from "@/lib/market-search";
import styles from "./MarketPicker.module.css";

/** The market on screen, and a searchable, scrollable list of the others, by category. */
export function MarketPicker({ symbols, value, onChange }: { symbols: MarketSymbol[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [cursor, setCursor] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();

  const current = symbols.find((s) => s.id === value);
  const shown = useMemo(() => filterMarkets(symbols, query, category), [symbols, query, category]);
  const categories = useMemo(() => MARKET_CATEGORIES.filter((c) => c.id === "all" || symbols.some((s) => s.category === c.id)), [symbols]);
  const active = Math.min(cursor, Math.max(0, shown.length - 1));

  function close() {
    setOpen(false);
    setQuery("");
  }
  function pick(id: string) {
    close();
    if (id !== value) onChange(id);
  }

  // Close on a click or tap outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) search.current?.focus();
  }, [open]);

  // Keep the highlighted row in view.
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, active, shown]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      root.current?.querySelector<HTMLElement>("button")?.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor(Math.min(active + 1, shown.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor(Math.max(active - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = shown[active];
      if (target) pick(target.id);
    }
  }

  return (
    <div className={styles.root} ref={root} onKeyDown={open ? onKeyDown : undefined}>
      <button
        type="button"
        className={styles.trigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`Market: ${current?.name ?? value}. Change market`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <strong>{value}</strong>
        <span className={styles.triggerName}>{current?.name}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open ? (
        <div className={styles.panel}>
          <input
            ref={search}
            className={styles.search}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={shown[active] ? `${listId}-${shown[active].id}` : undefined}
            aria-label="Search markets"
            placeholder="Search markets, e.g. eur, bitcoin, gold"
            autoComplete="off"
            spellCheck={false}
            maxLength={40}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
            }}
          />
          <div className={styles.tabs} role="tablist" aria-label="Market type">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={category === c.id}
                className={styles.tab}
                onClick={() => {
                  setCategory(c.id);
                  setCursor(0);
                  search.current?.focus();
                }}
              >
                {c.label}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className={styles.empty}>No market matches “{query.trim()}”.</p>
          ) : (
            <ul className={styles.list} id={listId} role="listbox" aria-label="Markets" ref={list}>
              {shown.map((s, index) => (
                <li
                  key={s.id}
                  id={`${listId}-${s.id}`}
                  role="option"
                  aria-selected={s.id === value}
                  data-active={index === active}
                  className={styles.row}
                  onPointerEnter={() => setCursor(index)}
                  onClick={() => pick(s.id)}
                >
                  <strong>{s.id}</strong>
                  <span className={styles.rowName}>{s.name}</span>
                  <span className={styles.rowKind}>{MARKET_CATEGORIES.find((c) => c.id === s.category)?.label ?? s.category}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
