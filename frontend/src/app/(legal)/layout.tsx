import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "./legal.module.css";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.page}>
      <article className={styles.document}>
        <SiteHeader />
        {children}
        <nav className={styles.links} aria-label="Legal and support">
          <Link href="/contact">Support and contact</Link>
          <Link href="/terms">Terms of Service</Link>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/register">Create account</Link>
        </nav>
      </article>
    </main>
  );
}
