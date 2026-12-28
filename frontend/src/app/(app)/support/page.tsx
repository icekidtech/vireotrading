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
        <nav className={supportStyles.teamLinks} aria-label="For the team">
          <Link href="/support/inbox">Team inbox</Link>
          <Link href="/support/survey">Survey results</Link>
        </nav>
      ) : null}

      <section className={supportStyles.banner} aria-labelledby="survey-title">
        <div>
          <h2 id="survey-title">Got three minutes?</h2>
          <p>Tell us how you trade and what you would like the chart to do. It decides what we build next.</p>
        </div>
        <Link href="/survey" className={`button ${supportStyles.bannerButton}`}>
          Take the trader survey
        </Link>
      </section>

      <div className={supportStyles.layout}>
        <section className={supportStyles.chatPanel} aria-labelledby="chat-title">
          <header className={supportStyles.chatHead}>
            <span className={supportStyles.teamAvatar} aria-hidden="true">
              V
            </span>
            <div>
              <h2 id="chat-title">Chat with the Vireo team</h2>
              <p>A person reads every message. Answers can take a while, and they appear here.</p>
            </div>
          </header>
          {messages === null ? (
            <p className={supportStyles.error} role="alert">
              The conversation could not be loaded. Refresh the page in a moment.
            </p>
          ) : null}
          <Chat path="messages" initial={messages} label="Your conversation with the team" tall />
        </section>

        <div className={supportStyles.side}>
          <section className={supportStyles.card} aria-labelledby="feedback-title">
            <h2 id="feedback-title">Share feedback</h2>
            <p className={supportStyles.quiet}>An idea, a problem or a question. It goes to the team with the tool you pick, if any.</p>
            <FeedbackForm />
          </section>
          <section className={supportStyles.card} aria-labelledby="contact-title">
            <h2 id="contact-title">Contact us</h2>
            <p className={supportStyles.contactLine}>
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
      </div>
    </div>
  );
}
