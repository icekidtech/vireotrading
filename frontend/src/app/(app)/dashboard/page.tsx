import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { HeroStory, NewsCard } from "@/components/news/NewsCard";
import { PlaybookCard } from "@/components/playbooks/PlaybookCard";
import { Watchlist } from "@/components/dashboard/Watchlist";
import { backendFetch } from "@/lib/backend";
import { getClientIp, requireUser } from "@/lib/dal";
import { closedText, symbolsResponseSchema } from "@/lib/market";
import { frontPage, groupMarkets } from "@/lib/news";
import { featured } from "@/lib/playbooks";
import { loadPlaybooks } from "@/lib/playbooks-server";
import { loadMarketStatus, loadNews, loadQuotes, serverNow } from "@/lib/news-server";
import { ACCESS_COOKIE } from "@/lib/session-cookies";
import dashboard from "@/components/dashboard/dashboard.module.css";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Dashboard" };

const MARKS: Record<string, string> = { forex: "FX", metal: "XAU", crypto: "BTC" };

export default async function DashboardPage() {
  const user = await requireUser();
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const [markets, news, quotes, symbolsResponse, library] = await Promise.all([
    loadMarketStatus(),
    loadNews(12),
    loadQuotes(user.watchlist),
    backendFetch("/market/symbols", { accessToken, clientIp: await getClientIp() }),
    loadPlaybooks(),
  ]);
  const symbols = symbolsResponseSchema.safeParse(symbolsResponse.data);
  const groups = markets ? groupMarkets(markets) : [];
  const front = news ? frontPage(news.items, 3, 0) : null;
  const now = serverNow();

  return (
    <div data-roomy className={dashboard.layout}>
      <div className={dashboard.head}>
        <h1 className={styles.pageTitle}>Dashboard</h1>
        <p className={styles.pageIntro}>What is trading now, what is moving the markets, and the prices you follow.</p>
      </div>

      <section className={dashboard.markets} aria-labelledby="markets-title">
        <div className={dashboard.sectionHead}>
          <h2 id="markets-title">Markets now</h2>
          <Link href="/chart">Open the chart</Link>
        </div>
        {groups.length > 0 ? (
          <div className={dashboard.marketCards}>
            {groups.map((group) => (
              <Link key={group.category} href="/chart" className={dashboard.marketCard} data-open={group.open} data-mark={MARKS[group.category] ?? ""}>
                <span className={dashboard.marketTop}>
                  <span className={dashboard.marketName}>{group.label}</span>
                  <span className={dashboard.pill}>{group.open ? "Open" : "Closed"}</span>
                </span>
                <span>
                  <span className={dashboard.marketCount}>
                    {group.count} {group.count === 1 ? "market" : "markets"}
                  </span>
                  <span className={dashboard.marketNote} style={{ display: "block", marginTop: 4 }}>
                    {group.open ? "Trading now" : (closedText({ open: false, opensAt: group.opensAt, reason: group.reason }) ?? "Closed")}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className={dashboard.empty}>Market hours are not available right now.</p>
        )}
      </section>

      <section className={dashboard.news} aria-labelledby="news-title">
        <div className={dashboard.sectionHead}>
          <h2 id="news-title">Latest news</h2>
          <Link href="/news">All news</Link>
        </div>
        {front?.hero ? (
          <>
            <HeroStory item={front.hero} now={now} compact />
            <div className={dashboard.cards} style={{ marginTop: 14 }}>
              {front.cards.map((item) => (
                <NewsCard key={item.id} item={item} now={now} />
              ))}
            </div>
          </>
        ) : (
          <p className={dashboard.empty}>{news ? "No headlines yet. They appear as the news sources report." : "News is not available right now."}</p>
        )}
      </section>

      <section className={dashboard.playbooks} aria-labelledby="playbooks-title">
        <div className={dashboard.sectionHead}>
          <h2 id="playbooks-title">Playbooks</h2>
          <Link href="/playbooks">All playbooks</Link>
        </div>
        {library && library.playbooks.length > 0 ? (
          <div className={dashboard.cards}>
            {featured(library.playbooks, user.playbookBookmarks, 3).map((playbook) => (
              <PlaybookCard key={playbook.id} playbook={playbook} />
            ))}
          </div>
        ) : (
          <p className={dashboard.empty}>Playbooks are not available right now.</p>
        )}
      </section>

      <aside className={dashboard.watch}>
        {symbols.success ? (
          <Watchlist symbols={symbols.data.symbols} initialIds={user.watchlist} initialQuotes={quotes} />
        ) : (
          <section className={styles.panel}>
            <p className={dashboard.empty}>The watchlist is not available right now. Refresh the page in a moment.</p>
          </section>
        )}
      </aside>
    </div>
  );
}
