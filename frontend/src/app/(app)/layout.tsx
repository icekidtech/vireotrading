import { cookies } from "next/headers";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { NavLinks } from "@/components/NavLinks";
import { SidebarToggle } from "@/components/SidebarToggle";
import { ThemeSync } from "@/components/ThemeProvider";
import { VerifyEmailBanner } from "@/components/VerifyEmailBanner";
import { requireUser } from "@/lib/dal";
import { displayName, initialOf } from "@/lib/display";
import { NAV_COOKIE } from "@/lib/nav-cookie";
import { logoutAction } from "../(auth)/actions";
import styles from "./app.module.css";

async function Shell({ children }: { children: React.ReactNode }) {
  // Verified with the backend on every render: a revoked or deleted session never sees the app.
  const user = await requireUser();
  const collapsed = (await cookies()).get(NAV_COOKIE)?.value === "collapsed";
  const initial = initialOf(user);

  return (
    <div className={styles.shell} data-shell data-collapsed={collapsed}>
      <ThemeSync theme={user.theme} />

      <aside className={styles.sidebar}>
        <div className={styles.sidebarTop}>
          <Brand />
          <SidebarToggle collapsed={collapsed} />
        </div>
        <nav className={styles.navMain} aria-label="Main">
          <NavLinks items={["dashboard", "chart", "playbooks", "news"]} variant="sidebar" />
        </nav>
        <nav className={styles.navFooter} aria-label="Account">
          <NavLinks items={["support", "settings"]} variant="sidebar" />
          <form action={logoutAction}>
            <button type="submit" className={styles.signOut} title="Sign out">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <path d="M16 17l5-5-5-5M21 12H9" />
              </svg>
              <span>Sign out</span>
            </button>
          </form>
        </nav>
      </aside>

      <div className={styles.main}>
        <header className={styles.topbar}>
          <div className={styles.topbarBrand}>
            <Brand />
          </div>
          <Link href="/settings" className={styles.user} aria-label="Account settings">
            <span className={styles.avatar} aria-hidden="true">
              {initial}
            </span>
            <span className={styles.userEmail}>{displayName(user)}</span>
          </Link>
        </header>
        {user.emailVerified || user.verifyBannerDismissed ? null : <VerifyEmailBanner />}
        <div className={styles.content}>{children}</div>
      </div>

      <nav className={styles.bottomNav} aria-label="Main">
        <NavLinks items={["dashboard", "chart", "playbooks", "news", "support", "settings"]} variant="bottom" />
      </nav>
    </div>
  );
}

// No Suspense boundary on purpose: the session check must finish before anything is sent, so a
// signed-out visitor gets a real redirect and never sees a partly streamed page.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Shell>{children}</Shell>;
}
