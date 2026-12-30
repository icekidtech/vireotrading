import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageList, Notes, Composer, ResolveButton } from "@/components/support/Thread";
import { TypingWatcher } from "@/components/support/TypingWatcher";
import { can, read, requirePermission } from "@/lib/api";
import { day, hm, short, when } from "@/lib/format";
import type { TicketDetail, TicketStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Ticket" };

const LABEL: Record<TicketStatus, string> = { waiting: "Waiting for a reply", answered: "Answered", resolved: "Resolved" };
const TAG: Record<TicketStatus, string> = { waiting: "tag warn", answered: "tag good", resolved: "tag" };

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePermission("support:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await read<TicketDetail>(`/admin/tickets/${id}`);
  const { ticket, person } = d;
  const canWrite = can(admin, "support:write");
  const display = person.name ?? person.email;
  const last = d.messages.at(-1)!;

  return (
    <div className="sup-thread">
      <div className="sup-pane">
        <header className="sup-head">
          <Link href="/support" className="back" aria-label="Back to the tickets">←</Link>
          <div className="who">
            <h2>{ticket.subject}</h2>
            <p className="muted">Ticket #{ticket.number} · {display} · opened {short(ticket.createdAt)}</p>
          </div>
          <span className={TAG[ticket.status]}>{LABEL[ticket.status]}</span>
          {canWrite ? <ResolveButton id={id} resolved={!ticket.open} /> : null}
        </header>

        <MessageList count={d.messages.length}>
          {d.messages.map((m, i) => {
            const newDay = i === 0 || day(d.messages[i - 1]!.createdAt) !== day(m.createdAt);
            return (
              <div key={m.id} className="sup-row">
                {newDay ? <p className="sup-day"><span>{day(m.createdAt)}</span></p> : null}
                <div className={m.fromTeam ? "msg team" : "msg"}>
                  {m.fromTeam ? null : <span className="avatar small" aria-hidden="true">{display.trim().charAt(0).toUpperCase()}</span>}
                  <div className="bubble">
                    <strong>{m.fromTeam ? "Vireo team" : display}</strong>
                    <p>{m.body}</p>
                    <time dateTime={m.createdAt}>{hm(m.createdAt)}</time>
                  </div>
                </div>
              </div>
            );
          })}
          {ticket.open ? <TypingWatcher id={id} name={display} messageCount={d.messageCount} /> : null}
        </MessageList>

        {!ticket.open ? (
          <p className="muted sup-readonly">
            This ticket is resolved{ticket.resolvedBy === "person" ? " (the person marked it solved)" : ""}, so it is closed: neither side can write in it. {canWrite ? "Reopen it above to reply." : ""}
          </p>
        ) : canWrite ? (
          <Composer id={id} />
        ) : (
          <p className="muted sup-readonly">You can read this ticket but not reply to it.</p>
        )}
      </div>

      <aside className="sup-side" aria-label="Details">
        <section className="sup-card" aria-labelledby="ticket-title">
          <h2 id="ticket-title">Ticket</h2>
          <dl className="rows">
            <div><dt>Number</dt><dd>#{ticket.number}</dd></div>
            <div><dt>Status</dt><dd><span className={TAG[ticket.status]}>{LABEL[ticket.status]}</span></dd></div>
            <div><dt>Opened</dt><dd>{when(ticket.createdAt)}</dd></div>
            <div><dt>Last message</dt><dd>{when(last.createdAt)}</dd></div>
            <div><dt>Messages</dt><dd>{d.messageCount}</dd></div>
            {ticket.resolvedAt ? <div><dt>Resolved</dt><dd>{when(ticket.resolvedAt)}</dd></div> : null}
          </dl>
        </section>

        <section className="sup-card" aria-labelledby="who-title">
          <h2 id="who-title">Opened by</h2>
          <div className="sup-person">
            <span className="avatar" aria-hidden="true">{display.trim().charAt(0).toUpperCase()}</span>
            <div>
              <strong>{display}</strong>
              <p className="muted">{person.email}</p>
            </div>
          </div>
          <p className="tags">
            <span className={person.emailVerifiedAt ? "tag good" : "tag warn"}>{person.emailVerifiedAt ? "Email verified" : "Email unconfirmed"}</span>
            {person.suspendedAt ? <span className="tag bad">Suspended</span> : null}
            {person.online ? <span className="tag good">Online</span> : null}
          </p>
          <dl className="rows">
            <div><dt>Name</dt><dd>{person.name ?? "Not given"}</dd></div>
            <div><dt>Email</dt><dd>{person.email}</dd></div>
            <div><dt>Joined</dt><dd>{when(person.createdAt)}</dd></div>
            <div><dt>Last active</dt><dd>{person.online ? "Now" : when(person.lastSeenAt)}</dd></div>
          </dl>
          {can(admin, "users:read") ? <Link href={`/users/${person.id}`} className="button quiet">View the full account →</Link> : null}
        </section>

        {d.otherTickets.length ? (
          <section className="sup-card" aria-labelledby="others-title">
            <h2 id="others-title">Their other tickets</h2>
            <ul className="mini-list">
              {d.otherTickets.map((other) => (
                <li key={other.id}>
                  <Link href={`/support/${other.id}`}>#{other.number} {other.subject}</Link>
                  <span className={other.status === "open" ? "tag good" : "tag"}>{other.status === "open" ? "Open" : "Resolved"}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <Notes id={id} canWrite={canWrite} notes={d.notes.map((note) => ({ ...note, when: short(note.createdAt) }))} />
      </aside>
    </div>
  );
}
