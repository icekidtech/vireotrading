import Link from "next/link";
import { Bars } from "@/components/Parts";
import { can, read, requireAdmin } from "@/lib/api";
import { day, toolName } from "@/lib/format";
import type { Overview } from "@/lib/types";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default async function OverviewPage() {
  const admin = await requireAdmin();
  // Someone who was not given the overview still lands somewhere that makes sense.
  if (!can(admin, "overview:read")) {
    return (
      <>
        <h1>Welcome, {admin.name}</h1>
        <p className="muted">Use the menu to open the parts of the dashboard you have been given.</p>
      </>
    );
  }
  const o = await read<Overview>("/admin/overview");
  const top = Math.max(1, ...o.signups.map((s) => s.n));
  const stat = (label: string, figure: number, note: string, href: string) => (
    <Link href={href} className="card" style={{ color: "inherit", textDecoration: "none" }}>
      <h2 className="muted">{label}</h2>
      <p className="figure">{figure.toLocaleString("en-GB")}</p>
      <p className="muted">{note}</p>
    </Link>
  );

  return (
    <>
      <h1>Overview</h1>
      <div className="cards">
        {stat("Accounts", o.accounts.total, `${o.accounts.confirmed} confirmed · ${o.accounts.suspended} suspended`, "/users")}
        {stat("Active this week", o.accounts.activeThisWeek, "signed in or kept a session going", "/users")}
        {stat("Drawings", o.drawings.total, `by ${count(o.drawings.people, "person", "people")} · ${count(o.indicators, "indicator")}`, "/users")}
        {stat("Chats waiting", o.waiting.chats, "need an answer", "/support")}
        {stat("Open feedback", o.waiting.feedback, `${count(o.waiting.contacts, "contact message")} open`, "/feedback")}
        {stat("Survey responses", o.surveys, "from traders", "/survey")}
      </div>
      <div className="grid">
        <section className="card" aria-labelledby="signups">
          <h2 id="signups">New accounts a day, last {o.signups.length} days (UTC)</h2>
          <p className="muted">Most in one day: {Math.max(0, ...o.signups.map((s) => s.n))}</p>
          <div className="columns">
            {o.signups.map((s) => (
              <div key={s.day} className="column" tabIndex={0} data-tip={`${day(s.day)}: ${s.n}`} aria-label={`${day(s.day)}: ${s.n}`}>
                <span style={{ height: `${(s.n / top) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="axis">
            <span>{day(o.signups[0]!.day)}</span>
            <span>{day(o.signups.at(-1)!.day)}</span>
          </div>
          <details>
            <summary>Show as a table</summary>
            <table>
              <thead><tr><th>Day</th><th>New accounts</th></tr></thead>
              <tbody>{o.signups.map((s) => <tr key={s.day}><td>{day(s.day)}</td><td>{s.n}</td></tr>)}</tbody>
            </table>
          </details>
        </section>
        <section className="card" aria-labelledby="tools">
          <h2 id="tools">Drawings by tool</h2>
          {o.tools.length ? <Bars rows={o.tools.map((t) => ({ label: toolName(t.kind), value: t.n }))} /> : <p className="muted">Nothing drawn yet.</p>}
        </section>
      </div>
    </>
  );
}
