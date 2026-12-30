import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Chat } from "@/components/support/Chat";
import supportStyles from "@/components/support/support.module.css";
import { requireUser } from "@/lib/dal";
import { idSchema } from "@/lib/support";
import { loadTicket } from "@/lib/support-server";
import styles from "../../app.module.css";

export const metadata: Metadata = { title: "Support ticket" };

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** One ticket: its messages and, while it is open, a box to write in. A solved ticket stays readable. */
export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();
  const thread = await loadTicket(id);
  if (!thread) notFound();
  const { ticket } = thread;

  return (
    <div data-roomy>
      <Link href="/support" className={supportStyles.back}>← All tickets</Link>
      <header className={supportStyles.threadHead}>
        <h1 className={styles.pageTitle}>{ticket.subject}</h1>
        <p className={supportStyles.quiet}>
          Ticket #{ticket.number} · opened {date(ticket.createdAt)} · {ticket.status === "open" ? "Open" : `Solved${ticket.resolvedAt ? ` on ${date(ticket.resolvedAt)}` : ""}`}
        </p>
      </header>
      <section className={supportStyles.card} aria-label="Ticket">
        <Chat ticketId={ticket.id} initial={thread} label={`Ticket ${ticket.number}: ${ticket.subject}`} />
      </section>
    </div>
  );
}
