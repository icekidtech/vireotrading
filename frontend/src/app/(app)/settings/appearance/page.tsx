import type { Metadata } from "next";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { requireUser } from "@/lib/dal";
import styles from "../../app.module.css";

export const metadata: Metadata = { title: "Appearance · Settings" };

export default async function AppearancePage() {
  await requireUser();

  return (
    <section className={styles.panel} aria-labelledby="appearance-title">
      <h2 id="appearance-title" className={styles.panelTitle}>
        Appearance
      </h2>
      <p className={styles.panelText}>Choose a theme. It&apos;s saved to your account, so it&apos;s the same on every device you sign in on.</p>
      <div className={styles.panelBody}>
        <ThemeSwitcher />
      </div>
    </section>
  );
}
