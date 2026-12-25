import Link from "next/link";
import { DIRECTION_LABELS, LEVEL_LABELS, marketsText, STYLE_LABELS, timeframesText, type PlaybookSummary } from "@/lib/playbooks";
import styles from "./playbooks.module.css";

/** A playbook as a card, tinted by its style. The whole card opens the playbook; `action` (the save button) sits on top of it. */
export function PlaybookCard({ playbook, action }: { playbook: PlaybookSummary; action?: React.ReactNode }) {
  return (
    <article className={`${styles.tone} ${styles.card}`} data-tone={playbook.style} data-mark={STYLE_LABELS[playbook.style]}>
      <div className={styles.badges}>
        <span className={styles.badge}>{LEVEL_LABELS[playbook.level]}</span>
        <span className={styles.badgeQuiet}>{STYLE_LABELS[playbook.style]}</span>
        <span className={styles.badgeQuiet}>{DIRECTION_LABELS[playbook.direction]}</span>
      </div>
      <h3 className={styles.cardTitle}>
        <Link href={`/playbooks/${playbook.id}`}>{playbook.title}</Link>
      </h3>
      <p className={styles.cardSummary}>{playbook.summary}</p>
      <p className={styles.cardMeta}>
        {marketsText(playbook.markets)} · {timeframesText(playbook.timeframes)}
      </p>
      {action ? <div className={styles.cardAction}>{action}</div> : null}
    </article>
  );
}

/** The star that saves a playbook. */
export function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
    </svg>
  );
}
