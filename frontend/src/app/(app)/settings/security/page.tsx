import type { Metadata } from "next";
import { DeleteAccount } from "@/components/settings/DeleteAccount";
import { PasswordForm } from "@/components/settings/PasswordForm";
import { requireUser } from "@/lib/dal";
import settings from "@/components/settings/settings.module.css";
import { logoutAction, logoutEverywhereAction } from "../../../(auth)/actions";
import styles from "../../app.module.css";

export const metadata: Metadata = { title: "Security · Settings" };

export default async function SecurityPage() {
  await requireUser();

  return (
    <>
      <section className={styles.panel} aria-labelledby="password-title">
        <h2 id="password-title" className={styles.panelTitle}>
          Password
        </h2>
        <p className={styles.panelText}>Change your password. We email you when it changes, so a change you did not make is noticed.</p>
        <div className={styles.panelBody}>
          <PasswordForm />
        </div>
      </section>

      <section className={styles.panel} aria-labelledby="signout-title">
        <h2 id="signout-title" className={styles.panelTitle}>
          Signing out
        </h2>
        <p className={styles.panelText}>Signing out of every device ends all your sessions. Devices stay signed in for up to 15 minutes after this, until their current access expires.</p>
        <div className={settings.actions}>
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

      <section className={`${styles.panel} ${settings.dangerPanel}`} aria-labelledby="delete-title">
        <h2 id="delete-title" className={styles.panelTitle}>
          Delete account
        </h2>
        <p className={styles.panelText}>Remove your account and everything in it. We ask for your password first.</p>
        <div className={styles.panelBody}>
          <DeleteAccount />
        </div>
      </section>
    </>
  );
}
