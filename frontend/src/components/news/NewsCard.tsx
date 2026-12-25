import { timeAgo, type NewsItem } from "@/lib/news";
import styles from "./news.module.css";

const OFFICIAL = new Set(["fed", "ecb"]);

/** The code that gives a story its colour and its watermark: the first currency it is about. A story about none has neither. */
export const toneOf = (item: NewsItem): string => item.currencies[0] ?? "";

/** A story as a card: coloured by its currency, with the headline, the publisher and a link to the original in a new tab. */
export function NewsCard({ item, now, size = "normal" }: { item: NewsItem; now: number; size?: "normal" | "small" }) {
  const code = toneOf(item);
  return (
    <article className={`${styles.tone} ${styles.card} ${size === "small" ? styles.cardSmall : ""}`} data-code={code} data-tone={code}>
      <div className={styles.badges}>
        {item.currencies.slice(0, 3).map((c) => (
          <span key={c} className={styles.badge}>
            {c}
          </span>
        ))}
        {OFFICIAL.has(item.source) ? <span className={styles.officialBadge}>Official</span> : null}
      </div>
      <h3 className={styles.cardTitle}>
        <a href={item.url} target="_blank" rel="noopener noreferrer">
          {item.title}
        </a>
      </h3>
      {size === "normal" && item.summary ? <p className={styles.cardSummary}>{item.summary}</p> : null}
      <p className={styles.cardMeta}>
        {item.publisher} · {timeAgo(item.publishedAt, now)}
      </p>
    </article>
  );
}

/** The featured story: big, with its summary and a button to the original. */
export function HeroStory({ item, now, compact = false }: { item: NewsItem; now: number; compact?: boolean }) {
  const code = toneOf(item);
  return (
    <article className={`${styles.tone} ${styles.hero} ${compact ? styles.heroCompact : ""}`} data-code={code} data-tone={code}>
      <div className={styles.badges}>
        <span className={styles.badge}>Featured</span>
        {item.currencies.slice(0, 3).map((c) => (
          <span key={c} className={styles.badge}>
            {c}
          </span>
        ))}
        {OFFICIAL.has(item.source) ? <span className={styles.officialBadge}>Official</span> : null}
      </div>
      <h2 className={styles.heroTitle}>{item.title}</h2>
      {item.summary ? <p className={styles.heroSummary}>{item.summary}</p> : null}
      <p className={styles.heroMeta}>
        {item.publisher} · {timeAgo(item.publishedAt, now)}
      </p>
      <a className={`button ${styles.heroButton}`} href={item.url} target="_blank" rel="noopener noreferrer">
        Read the full story
        <span className="visually-hidden"> (opens the publisher&apos;s page in a new tab)</span>
      </a>
    </article>
  );
}

/** A row of the newest stories across the top of the page. */
export function NewsTicker({ items, now }: { items: NewsItem[]; now: number }) {
  return (
    <ul className={styles.ticker} aria-label="Latest stories">
      {items.map((item) => (
        <li key={item.id} className={`${styles.tone} ${styles.tickerItem}`} data-tone={toneOf(item)}>
          <a href={item.url} target="_blank" rel="noopener noreferrer">
            {item.title}
          </a>
          <span>
            {item.publisher} · {timeAgo(item.publishedAt, now)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A numbered list of stories. */
export function TopStories({ items, now }: { items: NewsItem[]; now: number }) {
  return (
    <ol className={styles.top}>
      {items.map((item, index) => (
        <li key={item.id} className={styles.topItem}>
          <span className={styles.topNumber} aria-hidden="true">
            {index + 1}
          </span>
          <div>
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              {item.title}
            </a>
            <span>
              {item.publisher} · {timeAgo(item.publishedAt, now)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
