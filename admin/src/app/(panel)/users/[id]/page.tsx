import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountActions, DeleteAccount } from "@/components/Forms";
import { Bars } from "@/components/Parts";
import { can, read, requirePermission } from "@/lib/api";
import { describe, TONE } from "@/lib/activity";
import { clock, day, toolName, when } from "@/lib/format";
import type { AccountDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Account" };

const n = (value: number) => value.toLocaleString("en-GB");

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePermission("users:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await read<AccountDetail>(`/admin/users/${id}`);
  const u = d.user;
  const canWrite = can(me, "users:write");
  const canDelete = can(me, "users:delete");
  const closing = Boolean(u.deleteAfter);
  const display = u.name ?? u.email;

  const tiles: [string, string, string][] = [
    ["Drawings", n(d.drawings.reduce((sum, row) => sum + row.n, 0)), d.drawings.length ? `on ${d.drawings.length} ${d.drawings.length === 1 ? "market" : "markets"}` : "none yet"],
    ["Indicators", n(d.indicators), "added to charts"],
    ["Sign-ins", n(d.sessions), "sessions started"],
    ["Support tickets", n(d.tickets.length), d.tickets.length ? `${d.tickets.filter((t) => t.status === "open").length} open` : "none"],
    ["Feedback sent", n(d.feedbackSent), "from the tools and the form"],
    ["Saved", n(d.watchlist + d.playbooks), `${d.watchlist} watchlist · ${d.playbooks} playbooks`],
  ];

  return (
    <>
      <header className="profile">
        <span className="avatar big" aria-hidden="true">{display.trim().charAt(0).toUpperCase()}</span>
        <div className="info">
          <h1>{display}</h1>
          {u.name ? <p className="muted">{u.email}</p> : null}
          <p className="tags">
            <span className={u.emailVerifiedAt ? "tag good" : "tag warn"}>{u.emailVerifiedAt ? "Email verified" : "Email unconfirmed"}</span>
            {u.suspendedAt ? <span className="tag bad">Suspended</span> : null}
            {closing ? <span className="tag bad">Deletion scheduled</span> : null}
          </p>
        </div>
      </header>

      <div className="actionbar">
        <Link href="/users" className="button quiet">← Back to users</Link>
        {canWrite || canDelete ? <AccountActions id={u.id} suspended={Boolean(u.suspendedAt)} confirmed={Boolean(u.emailVerifiedAt)} closing={closing} canWrite={canWrite} canDelete={canDelete} /> : null}
      </div>

      {closing ? (
        <p className="banner bad" role="status">
          This account is closed and will be deleted for good on <strong>{when(u.deleteAfter!)}</strong>
          {d.deletesInDays !== null ? ` (in ${d.deletesInDays} ${d.deletesInDays === 1 ? "day" : "days"})` : ""}. The person cannot sign in. {canDelete ? "Cancel the deletion above to give the account back." : "Someone allowed to delete accounts can cancel it."}
        </p>
      ) : null}
      {u.suspendedAt ? <p className="banner" role="status">Suspended since {when(u.suspendedAt)}. They cannot sign in or use anything until it is lifted.</p> : null}

      <section className="stats even" aria-label="Usage">
        {tiles.map(([label, value, note]) => (
          <div key={label} className="stat">
            <h2>{label}</h2>
            <p className="figure">{value}</p>
            <p className="muted">{note}</p>
          </div>
        ))}
      </section>

      <div className="panels even-panels">
        <section className="card" aria-labelledby="profile">
          <h2 id="profile">Profile</h2>
          <dl className="details compact">
            <div><dt>Email</dt><dd>{u.email}</dd></div>
            <div><dt>Joined</dt><dd>{when(u.createdAt)}</dd></div>
            <div><dt>Last active</dt><dd>{when(d.lastSeenAt ?? u.lastSeenAt)}</dd></div>
            <div><dt>Theme</dt><dd className="cap">{d.theme ?? "default"}</dd></div>
            {d.accepted.map((a) => (
              <div key={`${a.document}-${a.version}`}><dt>Accepted {a.document}</dt><dd>version {a.version}, {when(a.acceptedAt)}</dd></div>
            ))}
          </dl>
        </section>

        <section className="card live" aria-labelledby="recent">
          <h2 id="recent">Recent activity</h2>
          {d.activity.length ? (
            <ul className="feed short">
              {d.activity.map((event) => {
                const { what } = describe({ ...event, userId: u.id, email: u.email, name: u.name });
                return (
                  <li key={event.id}>
                    <span className={`dot ${TONE[event.kind] ?? "plain"}`} aria-hidden="true" />
                    <span className="line">{what.charAt(0).toUpperCase() + what.slice(1)}</span>
                    <time dateTime={event.createdAt}>{day(event.createdAt)}, {clock(event.createdAt)}</time>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">Nothing recorded yet. Sign-ins from before the live feed existed were not kept.</p>
          )}
        </section>
      </div>

      <div className="panels even-panels">
        <section className="card" aria-labelledby="markets">
          <h2 id="markets">Drawings by market</h2>
          {d.drawings.length ? <Bars rows={d.drawings.map((row) => ({ label: row.symbol, value: row.n }))} /> : <p className="muted">No drawings yet.</p>}
        </section>
        <section className="card" aria-labelledby="tools">
          <h2 id="tools">Drawings by tool</h2>
          {d.tools.length ? <Bars rows={d.tools.map((row) => ({ label: toolName(row.kind), value: row.n }))} /> : <p className="muted">No drawings yet.</p>}
        </section>
      </div>

      <section className="card" aria-labelledby="tickets">
        <h2 id="tickets">Support tickets</h2>
        {d.tickets.length ? (
          <ul className="mini-list">
            {d.tickets.map((t) => (
              <li key={t.id}>
                <Link href={`/support/${t.id}`}>#{t.number} {t.subject}</Link>
                <span className={t.status === "open" ? "tag good" : "tag"}>{t.status === "open" ? "Open" : "Resolved"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No tickets from this person.</p>
        )}
      </section>

      <section className="card" aria-labelledby="feedback">
        <h2 id="feedback">Latest feedback</h2>
        {d.feedback.length ? (
          d.feedback.map((f) => (
            <p key={f.id} className="quote">
              <span className="muted">{when(f.createdAt)}{f.tool ? ` · ${toolName(f.tool)}` : ""}{f.rating ? ` · ${f.rating === "up" ? "Good" : "Not good"}` : ""}</span>
              {f.message ? `\n${f.message}` : ""}
            </p>
          ))
        ) : (
          <p className="muted">No feedback from this person.</p>
        )}
      </section>

      {canDelete && !closing ? (
        <section className="card danger-zone" aria-labelledby="danger">
          <h2 id="danger">Delete this account</h2>
          <p className="muted">
            This starts a 30-day countdown. The account is closed straight away (the person is signed out and cannot sign in), and after 30 days it is deleted for good with everything in it. Until then you can cancel and give it back.
          </p>
          <DeleteAccount id={u.id} email={u.email} />
        </section>
      ) : null}
    </>
  );
}
