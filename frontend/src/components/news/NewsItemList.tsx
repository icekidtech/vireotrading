import { timeAgo, type NewsItem } from "@/lib/news";
import styles from "./news.module.css";

const OFFICIAL = new Set(["fed", "ecb"]);

/** Headlines, each linking to the original story in a new tab. Plain markup, so the dashboard and the news page share it. */
export function NewsItemList({ items, now, showSummary = true }: { items: NewsItem[]; now: number; showSummary?: boolean }) {
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item.id} className={styles.item}>
          <a className={styles.title} href={item.url} target="_blank" rel="noopener noreferrer">
            {item.title}
          </a>
          <div className={styles.meta}>
            <span>{item.publisher}</span>
            {OFFICIAL.has(item.source) ? <span className={styles.official}>Official</span> : null}
            <span>{timeAgo(item.publishedAt, now)}</span>
            {item.currencies.slice(0, 4).map((code) => (
              <span key={code} className={styles.tag}>
                {code}
              </span>
            ))}
          </div>
          {showSummary && item.summary ? <p className={styles.summary}>{item.summary}</p> : null}
        </li>
      ))}
    </ul>
  );
}
