"use client";

import Link from "next/link";
import { useState } from "react";
import type { TicketSummary } from "@/lib/support";
import { NewTicket } from "./NewTicket";
import styles from "./support.module.css";

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Item({ ticket }: { ticket: TicketSummary }) {
  const open = ticket.status === "open";
  return (
    <li>
      <Link href={`/support/${ticket.id}`} className={styles.ticketItem}>
        <span className={styles.ticketTop}>
          <strong>{ticket.subject}</strong>
          <time dateTime={ticket.updatedAt} suppressHydrationWarning>{when(ticket.updatedAt)}</time>
        </span>
        <span className={styles.ticketPreview}>{ticket.teamReplied ? "Team: " : "You: "}{ticket.lastBody}</span>
        <span className={styles.ticketMeta}>Ticket #{ticket.number}</span>
        {open ? <span className={styles.pill} data-tone={ticket.teamReplied ? "reply" : "wait"}>{ticket.teamReplied ? "The team replied" : "Waiting for the team"}</span> : <span className={styles.pill}>Solved</span>}
      </Link>
    </li>
  );
}

/** The person's support tickets: the open ones, a button to open a new one, and the past (solved) ones, which can still be read. */
export function TicketsPanel({ tickets }: { tickets: TicketSummary[] | null }) {
  const [creating, setCreating] = useState(false);
  if (tickets === null) return <p className={styles.error} role="alert">Your tickets could not be loaded. Refresh the page in a moment.</p>;
  const open = tickets.filter((ticket) => ticket.status === "open");
  const past = tickets.filter((ticket) => ticket.status !== "open");

  return (
    <>
      <div className={styles.ticketsHead}>
        <div>
          <h2 id="tickets-title">Support tickets</h2>
          <p className={styles.quiet}>Open a ticket when something is wrong or you need help. A person on the team answers it here.</p>
        </div>
        {creating ? null : <button type="button" className="button buttonSmall" onClick={() => setCreating(true)}>New ticket</button>}
      </div>

      {creating || tickets.length === 0 ? <NewTicket onCancel={tickets.length ? () => setCreating(false) : undefined} /> : null}

      {open.length ? (
        <ul className={styles.ticketList} aria-label="Open tickets">
          {open.map((ticket) => <Item key={ticket.id} ticket={ticket} />)}
        </ul>
      ) : tickets.length ? (
        <p className={styles.quiet}>You have no open tickets.</p>
      ) : null}

      {past.length ? (
        <details className={styles.past}>
          <summary>Past tickets ({past.length})</summary>
          <ul className={styles.ticketList} aria-label="Past tickets">
            {past.map((ticket) => <Item key={ticket.id} ticket={ticket} />)}
          </ul>
        </details>
      ) : null}
    </>
  );
}
