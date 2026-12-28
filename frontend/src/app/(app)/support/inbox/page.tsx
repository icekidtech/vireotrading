import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Inbox } from "@/components/support/Inbox";
import { requireUser } from "@/lib/dal";
import { isSupportTeam, loadInbox } from "@/lib/support-server";
import styles from "../../app.module.css";

export const metadata: Metadata = { title: "Team inbox" };

export default async function InboxPage() {
  await requireUser();
  // The backend refuses anyone else too; to them this page does not exist.
  if (!(await isSupportTeam())) notFound();
  const inbox = await loadInbox();

  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>Team inbox</h1>
      <p className={styles.pageIntro}>Messages and feedback from traders. Reload the page to see new ones in the lists.</p>
      {inbox ? <Inbox inbox={inbox} /> : <p style={{ marginTop: 24 }}>The inbox is not available right now.</p>}
    </div>
  );
}
