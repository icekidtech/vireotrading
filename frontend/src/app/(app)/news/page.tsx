import type { Metadata } from "next";
import { EventList } from "@/components/news/EventList";
import {
  HeroStory,
  NewsCard,
  NewsTicker,
  TopStories,
} from "@/components/news/NewsCard";
import { NewsFeed } from "@/components/news/NewsFeed";
import { requireUser } from "@/lib/dal";
import { frontPage } from "@/lib/news";
import { loadCalendar, loadNews, serverNow } from "@/lib/news-server";
import newsStyles from "@/components/news/news.module.css";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "News" };

export default async function NewsPage() {
  await requireUser();
  const [news, calendar] = await Promise.all([loadNews(30), loadCalendar(60)]);
  const now = serverNow();
  const front = news ? frontPage(news.items) : null;
  const credits = (news?.sources ?? []).filter((source) => source.credit);
  const events = calendar?.events ?? [];

  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>News</h1>
      <p className={styles.pageIntro}>
        Central bank statements and market headlines that move currencies, gold
        and crypto.
      </p>

      {news && front?.hero ? (
        <>
          <NewsTicker items={front.ticker} now={now} />

          <div
            className={`${newsStyles.front} ${events.length === 0 ? newsStyles.frontSolo : ""}`}
          >
            <HeroStory item={front.hero} now={now} />
            {events.length > 0 ? (
              <aside className={newsStyles.dark} aria-labelledby="events-title">
                <div className={newsStyles.darkHead}>
                  <h2 id="events-title">Upcoming events</h2>
                  <a href="#calendar">Full calendar</a>
                </div>
                <EventList events={events.slice(0, 8)} />
              </aside>
            ) : null}
          </div>

          <div className={newsStyles.band}>
            <section aria-labelledby="dont-miss">
              <h2 id="dont-miss" className={newsStyles.sectionTitle}>
                Don&apos;t miss
              </h2>
              <div className={newsStyles.cards}>
                {front.cards.map((item) => (
                  <NewsCard key={item.id} item={item} now={now} />
                ))}
              </div>
            </section>
            <aside className={styles.panel} aria-labelledby="top-stories">
              <h2 id="top-stories" className={newsStyles.sectionTitle}>
                Top stories
              </h2>
              <TopStories items={front.top} now={now} />
            </aside>
          </div>

          <section className={newsStyles.block} aria-labelledby="all-headlines">
            <h2 id="all-headlines" className={newsStyles.sectionTitle}>
              All headlines
            </h2>
            <NewsFeed
              initial={news}
              sources={news.sources.map(({ id, label }) => ({ id, label }))}
            />
          </section>
        </>
      ) : (
        <section className={`${styles.panel} ${newsStyles.block}`}>
          <p className={newsStyles.empty}>
            {news
              ? "No headlines yet. They appear as the news sources report."
              : "News is not available right now. Try again in a moment."}
          </p>
        </section>
      )}

      {events.length > 0 ? (
        <section
          id="calendar"
          className={newsStyles.block}
          aria-labelledby="calendar-title"
        >
          <h2 id="calendar-title" className={newsStyles.sectionTitle}>
            Economic calendar
          </h2>
          <div className={styles.panel}>
            <p className={styles.panelText}>
              Releases and decisions that can move the markets, in UTC. A red
              dot is high impact, an amber dot medium.
            </p>
            <div className={`${styles.panelBody} ${newsStyles.calendarGrid}`}>
              <EventList events={events} />
            </div>
          </div>
        </section>
      ) : null}

      <p className={newsStyles.credits}>
        Headlines link to the original publishers. News can lag behind the
        market and is not investment advice.
        {/*{credits.map((source) => (
          <span key={source.id}>
            {" "}
            <a
              href={source.credit!.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {source.credit!.text}
            </a>
            .
          </span>
        ))}
          */}
      </p>
    </div>
  );
}
