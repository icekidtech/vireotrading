import type { Metadata } from "next";
import Link from "next/link";
import { EventList } from "@/components/news/EventList";
import { NewsItemList } from "@/components/news/NewsItemList";
import { requireUser } from "@/lib/dal";
import { closedText } from "@/lib/market";
import { groupMarkets } from "@/lib/news";
import { loadCalendar, loadMarketStatus, loadNews, serverNow } from "@/lib/news-server";
import newsStyles from "@/components/news/news.module.css";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await requireUser();
  const [markets, news, calendar] = await Promise.all([loadMarketStatus(), loadNews(6), loadCalendar(8)]);
  const groups = markets ? groupMarkets(markets) : [];
  const now = serverNow();

  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>Dashboard</h1>
      <p className={styles.pageIntro}>What is trading now, what is coming up, and what is moving the markets.</p>

      <div className={newsStyles.grid}>
        <section className={`${styles.panel} ${newsStyles.wide}`} aria-labelledby="markets-title">
          <h2 id="markets-title" className={styles.panelTitle}>
            Markets now
          </h2>
          {groups.length > 0 ? (
            <div className={newsStyles.markets}>
              {groups.map((group) => (
                <Link key={group.category} href="/chart" className={`${newsStyles.market} ${group.open ? newsStyles.open : ""}`} style={{ textDecoration: "none", color: "inherit" }}>
                  <span className={newsStyles.marketName}>
                    <span className={newsStyles.dot} aria-hidden="true" />
                    {group.label}
                    <span className="visually-hidden">{group.open ? " is open" : " is closed"}</span>
                  </span>
                  <span className={newsStyles.marketNote}>
                    {group.open ? `Open · ${group.count} ${group.count === 1 ? "market" : "markets"}` : (closedText({ open: false, opensAt: group.opensAt, reason: group.reason }) ?? "Closed")}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className={newsStyles.empty}>Market hours are not available right now.</p>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="news-title">
          <div className={newsStyles.panelHead}>
            <h2 id="news-title" className={styles.panelTitle}>
              Latest news
            </h2>
            <Link href="/news">All news</Link>
          </div>
          {news && news.items.length > 0 ? <NewsItemList items={news.items} now={now} showSummary={false} /> : <p className={newsStyles.empty}>{news ? "No headlines yet. They appear as the news sources report." : "News is not available right now."}</p>}
        </section>

        <section className={styles.panel} aria-labelledby="events-title">
          <div className={newsStyles.panelHead}>
            <h2 id="events-title" className={styles.panelTitle}>
              Upcoming events
            </h2>
            <Link href="/news">Calendar</Link>
          </div>
          {calendar && calendar.events.length > 0 ? <EventList events={calendar.events} /> : <p className={newsStyles.empty}>{calendar ? "No events are listed yet." : "The calendar is not available right now."}</p>}
        </section>
      </div>
    </div>
  );
}
