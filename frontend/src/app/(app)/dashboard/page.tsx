import type { Metadata } from "next";
import { ResendVerification } from "@/components/ResendVerification";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { requireUser } from "@/lib/dal";
import { logoutEverywhereAction } from "../../(auth)/actions";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  const memberSince = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(user.createdAt);

  return (
    <>
      <h1 className={styles.pageTitle}>Dashboard</h1>
      <p className={styles.pageIntro}>Your account and preferences.</p>

      <div className={styles.sections}>
        <section className={styles.panel} aria-labelledby="account-title">
          <h2 id="account-title" className={styles.panelTitle}>
            Account
          </h2>
          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div className={styles.fact}>
              <dt>Email status</dt>
              <dd className={user.emailVerified ? styles.verified : styles.unverified}>
                {user.emailVerified ? "Confirmed" : "Not confirmed yet"}
              </dd>
            </div>
            <div className={styles.fact}>
              <dt>Member since</dt>
              <dd>{memberSince}</dd>
            </div>
          </dl>
          {user.emailVerified ? null : <ResendVerification />}
        </section>

        <section className={styles.panel} aria-labelledby="appearance-title">
          <h2 id="appearance-title" className={styles.panelTitle}>
            Appearance
          </h2>
          <p className={styles.panelText}>Choose a colour theme. It changes the whole app and is remembered on this device.</p>
          <div className={styles.panelBody}>
            <ThemeSwitcher variant="cards" />
          </div>
        </section>

        <section className={styles.panel} aria-labelledby="security-title">
          <h2 id="security-title" className={styles.panelTitle}>
            Security
          </h2>
          <p className={styles.panelText}>
            Signing out of every device ends all your sessions. Devices stay signed in for up to 15 minutes after this, until
            their current access expires.
          </p>
          <form action={logoutEverywhereAction} className={styles.actions}>
            <button type="submit" className="button buttonQuiet">
              Sign out of all devices
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
