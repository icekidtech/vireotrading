import type { Metadata } from "next";
import { EventList } from "@/components/news/EventList";
import { NewsFeed } from "@/components/news/NewsFeed";
import { requireUser } from "@/lib/dal";
import { loadCalendar, loadNews } from "@/lib/news-server";
import newsStyles from "@/components/news/news.module.css";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "News" };

export default async function NewsPage() {
  await requireUser();
  const [news, calendar] = await Promise.all([loadNews(20), loadCalendar(40)]);
  const credits = (news?.sources ?? []).filter((source) => source.credit);

  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>News</h1>
      <p className={styles.pageIntro}>Central bank statements, economic releases and market headlines that move currencies, gold and crypto.</p>

      <div className={newsStyles.layout}>
        <section className={styles.panel} aria-labelledby="headlines-title">
          <h2 id="headlines-title" className="visually-hidden">
            Headlines
          </h2>
          {news ? (
            <NewsFeed initial={news} sources={news.sources.map(({ id, label }) => ({ id, label }))} />
          ) : (
            <p className={newsStyles.empty}>News is not available right now. Try again in a moment.</p>
          )}
          <p className={newsStyles.credits}>
            Headlines link to the original publishers. News can lag behind the market and is not investment advice.
            {credits.map((source) => (
              <span key={source.id}>
                {" "}
                <a href={source.credit!.url} target="_blank" rel="noopener noreferrer">
                  {source.credit!.text}
                </a>
                .
              </span>
            ))}
          </p>
        </section>

        <aside className={styles.panel} aria-labelledby="events-title">
          <h2 id="events-title" className={styles.panelTitle}>
            Upcoming events
          </h2>
          <p className={styles.panelText}>Releases and decisions that can move the markets, in UTC.</p>
          <div className={styles.panelBody}>
            {calendar && calendar.events.length > 0 ? <EventList events={calendar.events} /> : <p className={newsStyles.empty}>{calendar ? "No events are listed yet." : "The calendar is not available right now."}</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
