import { AuthMotion } from "@/components/AuthMotion";
import { AuthScene } from "@/components/AuthScene";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "./auth.module.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.page}>
      <AuthMotion />
      <div className={styles.card}>
        <section className={styles.formSide}>
          <SiteHeader />
          {children}
        </section>
        <aside className={styles.artSide} aria-hidden="true">
          <AuthScene />
          <p className={styles.tagline}>Charting, simplified.</p>
        </aside>
      </div>
    </main>
  );
}
