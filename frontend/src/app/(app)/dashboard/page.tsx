import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/dal";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await requireUser();

  return (
    <>
      <h1 className={styles.pageTitle}>Dashboard</h1>
      <p className={styles.pageIntro}>Your trading workspace.</p>

      <div className={styles.sections}>
        <section className={`${styles.panel} ${styles.empty}`} aria-labelledby="workspace-title">
          <h2 id="workspace-title" className={styles.emptyTitle}>
            Your charts are ready
          </h2>
          <p className={styles.panelText}>
            Gold, 30+ crypto pairs and six currency pairs, from the 1-minute chart to the weekly, with drawing tools and indicators.
            AI marking is coming next, and will show up on the chart as it&apos;s released.
          </p>
          <Link href="/chart" className="button">
            Open the chart
          </Link>
        </section>
      </div>
    </>
  );
}
