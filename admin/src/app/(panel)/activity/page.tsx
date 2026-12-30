import type { Metadata } from "next";
import Link from "next/link";
import { ListFooter } from "@/components/ListFooter";
import { read, requirePermission } from "@/lib/api";
import { day, hm, pageNumber } from "@/lib/format";
import type { ActivityList } from "@/lib/types";

export const metadata: Metadata = { title: "Activity" };

const KINDS = [
  ["all", "All"],
  ["support", "Support"],
  ["people", "Accounts"],
  ["team", "Team"],
  ["account", "Own account"],
] as const;
const RANGES = [
  ["all", "All time"],
  ["today", "Last 24 hours"],
  ["week", "Last 7 days"],
  ["month", "Last 30 days"],
] as const;
const SIZES = ["25", "50", "100"];
const n = (value: number) => value.toLocaleString("en-GB");
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("audit:read");
  const params = await searchParams;
  const kind = KINDS.some(([v]) => v === params.kind) ? one(params.kind) : "all";
  const range = RANGES.some(([v]) => v === params.range) ? one(params.range) : "all";
  const q = one(params.q).slice(0, 100);
  const admin = one(params.admin).slice(0, 254);
  const pageSize = SIZES.includes(one(params.pageSize)) ? one(params.pageSize) : "25";
  const page = pageNumber(params.page);
  const data = await read<ActivityList>(`/admin/activity?${new URLSearchParams({ kind, range, q, admin, page: String(page), pageSize })}`);
  const filtered = kind !== "all" || range !== "all" || q || admin;
  const link = (changes: Record<string, string>) => {
    const next = new URLSearchParams({ kind, range, q, admin, pageSize, ...changes });
    for (const [key, value] of [...next]) if (!value || value === "all") next.delete(key);
    return `?${next}`;
  };

  return (
    <>
      <div className="head">
        <h1>Activity</h1>
        <p className="muted">What the team has done in this dashboard</p>
      </div>

      <section className="stats three even" aria-label="Activity figures">
        <div className="stat"><h2>Last 24 hours</h2><p className="figure">{n(data.stats.today)}</p><p className="muted">{data.stats.today === 1 ? "action" : "actions"}</p></div>
        <div className="stat"><h2>Last 7 days</h2><p className="figure">{n(data.stats.week)}</p><p className="muted">{data.stats.week === 1 ? "action" : "actions"}</p></div>
        <div className="stat"><h2>Active admins</h2><p className="figure">{n(data.stats.activeAdmins)}</p><p className="muted">in the last 7 days</p></div>
      </section>

      <section className="card list" aria-label="Activity log">
        <div className="toolbar">
          <nav className="segments" aria-label="Kind of action">
            {KINDS.map(([value, label]) => (
              <Link key={value} href={link({ kind: value, page: "" })} aria-current={kind === value}>{label}</Link>
            ))}
          </nav>
          <form className="row search filters" role="search">
            <input name="q" defaultValue={q} placeholder="Search actions, people, admins" aria-label="Search the log" maxLength={100} />
            <select name="admin" defaultValue={admin} aria-label="Admin">
              <option value="">Every admin</option>
              {data.admins.map((email) => <option key={email} value={email}>{email}</option>)}
            </select>
            <select name="range" defaultValue={range} aria-label="Time">
              {RANGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="pageSize" value={pageSize} />
            <button className="button" type="submit">Apply</button>
            {filtered ? <Link className="button quiet" href={`?pageSize=${pageSize}`}>Clear</Link> : null}
          </form>
        </div>

        {data.actions.length ? (
          <ul className="log">
            {data.actions.map((a) => (
              <li key={a.id}>
                <span className="avatar small" aria-hidden="true">{a.adminEmail.charAt(0).toUpperCase()}</span>
                <div className="what">
                  <p><Link className="who" href={link({ admin: a.adminEmail, page: "" })}>{a.adminEmail}</Link> {a.action}{a.target ? <> · <span className="muted">{a.target}</span></> : null}</p>
                </div>
                <time className="muted" dateTime={a.createdAt}>{day(a.createdAt)}, {hm(a.createdAt)} UTC</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted empty">{filtered ? "Nothing matches these filters." : "Nothing yet."}</p>
        )}
        <ListFooter page={page} total={data.total} pageSize={data.pageSize} />
      </section>
    </>
  );
}
