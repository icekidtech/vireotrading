import type { Metadata } from "next";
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
            Charts are on the way
          </h2>
          <p className={styles.panelText}>
            We&apos;re releasing Vireo Trading one piece at a time: live charts first, then the drawing tools, then AI that
            does the manual marking. Each one shows up here as soon as it&apos;s ready. Your account and preferences are in
            Settings.
          </p>
        </section>
      </div>
    </>
  );
}
