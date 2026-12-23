import type { Metadata } from "next";
import { SendConfirmation } from "@/components/SendConfirmation";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { requireUser } from "@/lib/dal";
import { logoutAction, logoutEverywhereAction } from "../../(auth)/actions";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const memberSince = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(user.createdAt);

  return (
    <>
      <h1 className={styles.pageTitle}>Settings</h1>
      <p className={styles.pageIntro}>Your account and how the app looks.</p>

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
              {user.emailVerified ? null : <SendConfirmation />}
            </div>
            <div className={styles.fact}>
              <dt>Member since</dt>
              <dd>{memberSince}</dd>
            </div>
          </dl>
        </section>

        <section className={styles.panel} aria-labelledby="appearance-title">
          <h2 id="appearance-title" className={styles.panelTitle}>
            Appearance
          </h2>
          <p className={styles.panelText}>Choose a theme. It&apos;s saved to your account, so it&apos;s the same on every device you sign in on.</p>
          <div className={styles.panelBody}>
            <ThemeSwitcher />
          </div>
        </section>

        <section className={styles.panel} aria-labelledby="security-title">
          <h2 id="security-title" className={styles.panelTitle}>
            Sign out
          </h2>
          <p className={styles.panelText}>
            Signing out of every device ends all your sessions. Devices stay signed in for up to 15 minutes after this, until
            their current access expires.
          </p>
          <div className={styles.actions}>
            <form action={logoutAction}>
              <button type="submit" className="button buttonQuiet">
                Sign out
              </button>
            </form>
            <form action={logoutEverywhereAction}>
              <button type="submit" className="button buttonQuiet">
                Sign out of all devices
              </button>
            </form>
          </div>
        </section>
      </div>
    </>
  );
}
