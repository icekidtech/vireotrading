import type { Metadata } from "next";
import Link from "next/link";
import { FeedbackForm } from "@/components/support/FeedbackForm";
import { MyFeedback } from "@/components/support/MyFeedback";
import { TicketsPanel } from "@/components/support/TicketsPanel";
import supportStyles from "@/components/support/support.module.css";
import { requireUser } from "@/lib/dal";
import { SUPPORT_EMAIL } from "@/lib/support";
import { loadMyFeedback, loadTickets, supportWhatsapp } from "@/lib/support-server";
import styles from "../app.module.css";

export const metadata: Metadata = { title: "Support" };

export default async function SupportPage() {
  await requireUser();
  const [tickets, myFeedback] = await Promise.all([loadTickets(), loadMyFeedback()]);
  const whatsapp = supportWhatsapp();

  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>Support</h1>
      <p className={styles.pageIntro}>Something wrong? Open a ticket and we will fix it. Got an idea or an opinion? Share feedback. You trade, we build.</p>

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
        <section className={supportStyles.card} aria-labelledby="tickets-title">
          <TicketsPanel tickets={tickets} />
        </section>

        <div className={supportStyles.side}>
          <section className={supportStyles.card} aria-labelledby="feedback-title">
            <h2 id="feedback-title">Share feedback</h2>
            <p className={supportStyles.quiet}>An idea, an opinion or a question that is not a problem to fix. It goes to the team with the tool you pick, if any.</p>
            <FeedbackForm />
          </section>
          {myFeedback ? <MyFeedback items={myFeedback} /> : null}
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
