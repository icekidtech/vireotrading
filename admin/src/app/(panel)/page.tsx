import Link from "next/link";
import { Bars } from "@/components/Parts";
import { Refresh } from "@/components/Refresh";
import { LiveActivity } from "@/components/LiveActivity";
import { can, read, requireAdmin } from "@/lib/api";
import { day, toolName } from "@/lib/format";
import type { LiveEvent, Overview } from "@/lib/types";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const figure = (n: number) => n.toLocaleString("en-GB");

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
  const [o, live] = await Promise.all([read<Overview>("/admin/overview"), can(admin, "activity:read") ? read<{ events: LiveEvent[] }>("/admin/live") : Promise.resolve(null)]);
  const top = Math.max(1, ...o.signups.map((s) => s.n));
  const busiest = Math.max(0, ...o.signups.map((s) => s.n));

  return (
    <>
      <Refresh seconds={30} />
      <h1>Overview</h1>

      <section className="stats" aria-label="Key figures">
        <Link href="/users" className="stat wide">
          <h2>Accounts</h2>
          <p className="figure">{figure(o.accounts.total)}</p>
          <p className="online">
            <span className={o.accounts.onlineNow ? "pulse on" : "pulse"} aria-hidden="true" />
            <strong>{figure(o.accounts.onlineNow)}</strong> online now
          </p>
          <p className="muted">{o.accounts.confirmed} confirmed · {o.accounts.suspended} suspended</p>
        </Link>
        <Link href="/users" className="stat">
          <h2>Active this week</h2>
          <p className="figure">{figure(o.accounts.activeThisWeek)}</p>
          <p className="muted">signed in or kept a session going</p>
        </Link>
        <Link href="/users" className="stat">
          <h2>Drawings</h2>
          <p className="figure">{figure(o.drawings.total)}</p>
          <p className="muted">by {count(o.drawings.people, "person", "people")} · {count(o.indicators, "indicator")}</p>
        </Link>
        <Link href="/support" className="stat">
          <h2>Tickets waiting</h2>
          <p className="figure">{figure(o.waiting.chats)}</p>
          <p className="muted">need an answer</p>
        </Link>
        <Link href="/feedback" className="stat">
          <h2>Open feedback</h2>
          <p className="figure">{figure(o.waiting.feedback)}</p>
          <p className="muted">{count(o.waiting.contacts, "contact message")} open</p>
        </Link>
        <Link href="/survey" className="stat">
          <h2>Survey responses</h2>
          <p className="figure">{figure(o.surveys)}</p>
          <p className="muted">from traders</p>
        </Link>
      </section>

      <div className="panels">
        <section className="card" aria-labelledby="signups">
          <div className="head">
            <h2 id="signups">New accounts a day</h2>
            <Link href="/new-accounts">View as a table →</Link>
          </div>
          <p className="muted">Last {o.signups.length} days (UTC) · most in one day: {busiest}</p>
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
        </section>
        <section className="card" aria-labelledby="tools">
          <h2 id="tools">Drawings by tool</h2>
          {o.tools.length ? <Bars rows={o.tools.map((t) => ({ label: toolName(t.kind), value: t.n }))} /> : <p className="muted">Nothing drawn yet.</p>}
        </section>
      </div>

      {live ? <LiveActivity initial={live.events} canOpenUsers={can(admin, "users:read")} /> : null}
    </>
  );
}
