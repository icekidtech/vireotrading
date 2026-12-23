import Link from "next/link";
import { Brand } from "@/components/Brand";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { requireUser } from "@/lib/dal";
import { logoutAction } from "../(auth)/actions";
import styles from "./app.module.css";

async function Shell({ children }: { children: React.ReactNode }) {
  // Verified with the backend on every render: a revoked or deleted session never sees the app.
  const user = await requireUser();

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <Brand />
        <nav className={styles.nav} aria-label="Main">
          <Link href="/dashboard" className={styles.navItem} aria-current="page">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <rect x="3" y="3" width="7" height="9" rx="1.5" />
              <rect x="14" y="3" width="7" height="5" rx="1.5" />
              <rect x="14" y="12" width="7" height="9" rx="1.5" />
              <rect x="3" y="16" width="7" height="5" rx="1.5" />
            </svg>
            Dashboard
          </Link>
        </nav>
      </aside>
      <div className={styles.main}>
        <header className={styles.topbar}>
          <div className={styles.topbarBrand}>
            <Brand />
          </div>
          <div className={styles.topbarEnd}>
            <ThemeSwitcher />
            <span className={styles.email} title={user.email}>
              {user.email}
            </span>
            <form action={logoutAction}>
              <button type="submit" className="button buttonQuiet buttonSmall">
                Sign out
              </button>
            </form>
          </div>
        </header>
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
}

// No Suspense boundary on purpose: the session check must finish before anything is sent, so a
// signed-out visitor gets a real redirect and never sees a partly streamed page.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Shell>{children}</Shell>;
}
