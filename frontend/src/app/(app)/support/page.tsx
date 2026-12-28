import type { Metadata } from "next";
import Link from "next/link";
import { Chat } from "@/components/support/Chat";
import { FeedbackForm } from "@/components/support/FeedbackForm";
import supportStyles from "@/components/support/support.module.css";
import { requireUser } from "@/lib/dal";
import { SUPPORT_EMAIL } from "@/lib/support";
import { isSupportTeam, loadChat, supportWhatsapp } from "@/lib/support-server";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Support" };

export default async function SupportPage() {
  await requireUser();
  const [messages, team] = await Promise.all([loadChat(), isSupportTeam()]);
  const whatsapp = supportWhatsapp();

  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>Support</h1>
      <p className={styles.pageIntro}>You trade, we build. Tell us what helps, what gets in the way and what is missing.</p>
      {team ? (
        <p style={{ marginTop: 12 }}>
          <Link href="/support/inbox">Open the team inbox</Link> · <Link href="/support/survey">Survey results</Link>
        </p>
      ) : null}

      <p style={{ marginTop: 12 }}>
        Got three minutes? <Link href="/survey">Take the trader survey</Link>.
      </p>

      <div className={supportStyles.layout}>
        <div className={supportStyles.column}>
          <section className={supportStyles.card} aria-labelledby="chat-title">
            <h2 id="chat-title">Chat with us</h2>
            <Chat path="messages" initial={messages} label="Your conversation with the team" />
          </section>
          <section className={supportStyles.card} aria-labelledby="contact-title">
            <h2 id="contact-title">Contact us</h2>
            <p className={supportStyles.quiet}>
              Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
              {whatsapp ? ", or send us a message on WhatsApp." : "."}
            </p>
            {whatsapp ? (
              <a className={`button buttonSmall ${supportStyles.whatsapp}`} href={whatsapp} target="_blank" rel="noreferrer">
                Message us on WhatsApp
              </a>
            ) : null}
          </section>
        </div>
        <section className={supportStyles.card} aria-labelledby="feedback-title">
          <h2 id="feedback-title">Submit feedback</h2>
          <FeedbackForm />
        </section>
      </div>
    </div>
  );
}
