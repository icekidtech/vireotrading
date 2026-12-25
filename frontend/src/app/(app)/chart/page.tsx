import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PriceChart } from "@/components/chart/PriceChart";
import { backendFetch } from "@/lib/backend";
import { getClientIp, requireUser } from "@/lib/dal";
import { DEFAULT_STYLE } from "@/lib/drawings";
import { symbolsResponseSchema } from "@/lib/market";
import { ACCESS_COOKIE } from "@/lib/session-cookies";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Chart" };

export default async function ChartPage({ searchParams }: { searchParams: Promise<{ market?: string | string[] }> }) {
  const user = await requireUser();
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const response = await backendFetch("/market/symbols", { accessToken, clientIp: await getClientIp() });
  const parsed = symbolsResponseSchema.safeParse(response.data);
  const symbols = response.status === 200 && parsed.success ? parsed.data.symbols : [];
  // A link such as /chart?market=EURUSD opens the chart on that market, if we offer it.
  const wanted = (await searchParams).market;
  const initialSymbol = typeof wanted === "string" ? symbols.find((s) => s.id === wanted.toUpperCase())?.id : undefined;

  return (
    <>
      <h1 className={styles.pageTitle}>Chart</h1>
      <p className={styles.pageIntro}>Gold, 30+ crypto pairs and six currency pairs, from the 1-minute chart to the weekly.</p>
      <div className={styles.sections}>
        {symbols.length > 0 ? (
          <PriceChart symbols={symbols} initialSymbol={initialSymbol} defaultStyle={user.drawingDefaults ?? DEFAULT_STYLE} savedColors={user.drawingColors} toolPrefs={user.toolPrefs} />
        ) : (
          <section className={`${styles.panel} ${styles.empty}`} role="alert">
            <h2 className={styles.emptyTitle}>Markets aren&apos;t available right now</h2>
            <p className={styles.panelText}>We couldn&apos;t load the list of markets. Refresh the page in a moment.</p>
          </section>
        )}
      </div>
    </>
  );
}
