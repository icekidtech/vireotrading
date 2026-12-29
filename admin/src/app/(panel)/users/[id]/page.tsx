import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountActions } from "@/components/Forms";
import { can, read, requirePermission } from "@/lib/api";
import { toolName, when } from "@/lib/format";
import type { AccountDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Account" };

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePermission("users:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await read<AccountDetail>(`/admin/users/${id}`);
  const u = d.user;

  return (
    <>
      <p><Link href="/users">← Users</Link></p>
      <h1>{u.name ?? u.email}</h1>
      <p>
        {u.suspendedAt ? <span className="tag bad">Suspended {when(u.suspendedAt)}</span> : null}
        <span className="tag">{u.emailVerifiedAt ? "Email confirmed" : "Email unconfirmed"}</span>
      </p>
      <div className="grid">
        <section className="card">
          <h2>Account</h2>
          <table>
            <tbody>
              <tr><th>Email</th><td>{u.email}</td></tr>
              <tr><th>Joined</th><td>{when(u.createdAt)}</td></tr>
              <tr><th>Last seen</th><td>{when(d.lastSeenAt)}</td></tr>
              <tr><th>Indicators</th><td>{d.indicators}</td></tr>
              <tr><th>Support messages</th><td>{d.messages ? <Link href={`/support/${u.id}`}>{d.messages}: open chat</Link> : 0}</td></tr>
              {d.accepted.map((a) => <tr key={`${a.document}-${a.version}`}><th>Accepted {a.document}</th><td>v{a.version}, {when(a.acceptedAt)}</td></tr>)}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>Drawings</h2>
          {d.drawings.length ? (
            <table>
              <tbody>{d.drawings.map((row) => <tr key={row.symbol}><th>{row.symbol}</th><td>{row.n}</td></tr>)}</tbody>
            </table>
          ) : <p className="muted">None yet.</p>}
          <h2>Latest feedback</h2>
          {d.feedback.length ? d.feedback.map((f) => (
            <p key={f.id} className="quote">
              <span className="muted">{when(f.createdAt)}{f.tool ? ` · ${toolName(f.tool)}` : ""}{f.rating ? ` · ${f.rating === "up" ? "Good" : "Not good"}` : ""}</span>
              {f.message ? `\n${f.message}` : ""}
            </p>
          )) : <p className="muted">None.</p>}
        </section>
        <section className="card">
          <h2>Actions</h2>
          {can(me, "users:write") || can(me, "users:delete") ? <AccountActions id={u.id} email={u.email} suspended={Boolean(u.suspendedAt)} confirmed={Boolean(u.emailVerifiedAt)} canWrite={can(me, "users:write")} canDelete={can(me, "users:delete")} /> : <p className="muted">You can look at this account but not change it.</p>}
        </section>
      </div>
    </>
  );
}
