"use client";

import { useMemo, useState } from "react";
import { TIMEFRAMES } from "@/lib/market";
import { filterPlaybooks, LEVEL_LABELS, LEVELS, MARKET_LABELS, NO_FILTERS, STYLE_LABELS, STYLES, type PlaybookFilters, type PlaybookSummary } from "@/lib/playbooks";
import { Select, type SelectOption } from "@/components/ui/Select";
import { PlaybookCard, StarIcon } from "./PlaybookCard";
import { useBookmarks } from "./useBookmarks";
import styles from "./playbooks.module.css";

const STYLE_OPTIONS: SelectOption[] = [{ value: "", label: "All styles" }, ...STYLES.map((style) => ({ value: style, label: STYLE_LABELS[style] }))];
const MARKET_OPTIONS: SelectOption[] = [{ value: "", label: "All markets" }, ...(Object.keys(MARKET_LABELS) as (keyof typeof MARKET_LABELS)[]).map((market) => ({ value: market, label: MARKET_LABELS[market] }))];
const TIMEFRAME_OPTIONS: SelectOption[] = [{ value: "", label: "All timeframes" }, ...TIMEFRAMES.map((timeframe) => ({ value: timeframe, label: timeframe }))];

/** The library: filters, a search, and the cards with a star to save each one. */
export function PlaybookBrowser({ playbooks, initialSaved }: { playbooks: PlaybookSummary[]; initialSaved: string[] }) {
  const [filters, setFilters] = useState<PlaybookFilters>(NO_FILTERS);
  const { saved, toggle, error } = useBookmarks(initialSaved);
  const shown = useMemo(() => filterPlaybooks(playbooks, filters, saved), [playbooks, filters, saved]);
  const set = <K extends keyof PlaybookFilters>(key: K, value: PlaybookFilters[K]) => setFilters((current) => ({ ...current, [key]: value }));
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  return (
    <div>
      <div className={styles.filters}>
        <div className={styles.chips} role="group" aria-label="Level">
          <button type="button" className={styles.chip} aria-pressed={filters.level === ""} onClick={() => set("level", "")}>
            All levels
          </button>
          {LEVELS.map((level) => (
            <button key={level} type="button" className={styles.chip} aria-pressed={filters.level === level} onClick={() => set("level", filters.level === level ? "" : level)}>
              {LEVEL_LABELS[level]}
            </button>
          ))}
          <button type="button" className={styles.chip} aria-pressed={filters.savedOnly} onClick={() => set("savedOnly", !filters.savedOnly)}>
            Saved ({saved.length})
          </button>
        </div>
        <div className={styles.searchRow}>
          <input className={styles.search} type="search" aria-label="Search playbooks" placeholder="Search playbooks, e.g. fibonacci, breakout" maxLength={60} value={filters.q} onChange={(event) => set("q", event.target.value)} />
          <Select compact className={styles.selectBox} label="Style" value={filters.style} onChange={(value) => set("style", value as PlaybookFilters["style"])} options={STYLE_OPTIONS} />
          <Select compact className={styles.selectBox} label="Market" value={filters.market} onChange={(value) => set("market", value as PlaybookFilters["market"])} options={MARKET_OPTIONS} />
          <Select compact className={styles.selectBox} label="Timeframe" value={filters.timeframe} onChange={(value) => set("timeframe", value)} options={TIMEFRAME_OPTIONS} />
          {filtered ? (
            <button type="button" className={styles.clear} onClick={() => setFilters(NO_FILTERS)}>
              Clear filters
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className={styles.problem}>
          {error}
        </p>
      ) : null}

      {shown.length === 0 ? (
        <p className={styles.empty}>{filters.savedOnly && saved.length === 0 ? "You have not saved any playbooks yet. Use the star on a card to keep it here." : "No playbook matches. Try clearing a filter."}</p>
      ) : (
        <div className={styles.cards}>
          {shown.map((playbook) => (
            <PlaybookCard
              key={playbook.id}
              playbook={playbook}
              action={
                <button type="button" className={styles.star} aria-pressed={saved.includes(playbook.id)} aria-label={saved.includes(playbook.id) ? `Remove ${playbook.title} from saved` : `Save ${playbook.title}`} title={saved.includes(playbook.id) ? "Saved" : "Save"} onClick={() => void toggle(playbook.id)}>
                  <StarIcon filled={saved.includes(playbook.id)} />
                </button>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
