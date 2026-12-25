import type { Metadata } from "next";
import { PlaybookBrowser } from "@/components/playbooks/PlaybookBrowser";
import { requireUser } from "@/lib/dal";
import { loadPlaybooks } from "@/lib/playbooks-server";
import playbookStyles from "@/components/playbooks/playbooks.module.css";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Playbooks" };

export default async function PlaybooksPage() {
  const user = await requireUser();
  const data = await loadPlaybooks();

  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>Playbooks</h1>
      <p className={styles.pageIntro}>Trading approaches written down as clear rules: what to look for, when to enter, where the stop goes, and where each one fails. Use them to build a plan, and practise on the chart.</p>

      <div style={{ marginTop: 24 }}>
        {data ? <PlaybookBrowser playbooks={data.playbooks} initialSaved={user.playbookBookmarks} /> : <p className={playbookStyles.empty}>Playbooks are not available right now. Try again in a moment.</p>}
      </div>

      <p className={playbookStyles.notice}>{data?.disclaimer ?? "Educational material, not investment advice."}</p>
    </div>
  );
}
