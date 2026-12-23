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
            Gold and Bitcoin, from the 1-minute chart to the weekly. Drawing tools and AI marking are coming next, one at a
            time, and will show up on the chart as they&apos;re released.
          </p>
          <Link href="/chart" className="button">
            Open the chart
          </Link>
        </section>
      </div>
    </>
  );
}
