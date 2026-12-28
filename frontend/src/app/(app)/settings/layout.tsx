import { SettingsNav } from "@/components/settings/SettingsNav";
import settings from "@/components/settings/settings.module.css";
import styles from "../app.module.css";

/** The frame every settings page shares: the title, and the menu down the side with the page you are on marked. */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>Settings</h1>
      <p className={styles.pageIntro}>Your profile, your password and how the app looks.</p>

      <div className={settings.layout}>
        <SettingsNav />
        <div className={settings.sections}>{children}</div>
      </div>
    </div>
  );
}
