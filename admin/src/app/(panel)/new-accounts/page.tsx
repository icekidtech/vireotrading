import type { Metadata } from "next";
import Link from "next/link";
import { read, requirePermission } from "@/lib/api";
import { day } from "@/lib/format";
import type { Overview } from "@/lib/types";

export const metadata: Metadata = { title: "New accounts" };

export default async function NewAccountsPage() {
  await requirePermission("overview:read");
  const { signups } = await read<Overview>("/admin/overview");
  const total = signups.reduce((sum, s) => sum + s.n, 0);
  const busiest = signups.reduce((best, s) => (s.n > best.n ? s : best), signups[0]!);
  const rows = signups.map((s, i) => ({ ...s, running: signups.slice(0, i + 1).reduce((sum, earlier) => sum + earlier.n, 0) }));
  return (
    <>
      <p><Link href="/">← Overview</Link></p>
      <div className="head">
        <h1>New accounts a day</h1>
        <p className="muted">Last {signups.length} days (UTC)</p>
      </div>
      <section className="stats two">
        <div className="stat">
          <h2>In this period</h2>
          <p className="figure">{total.toLocaleString("en-GB")}</p>
          <p className="muted">new accounts</p>
        </div>
        <div className="stat">
          <h2>Busiest day</h2>
          <p className="figure">{busiest.n.toLocaleString("en-GB")}</p>
          <p className="muted">{busiest.n ? day(busiest.day) : "no sign-ups yet"}</p>
        </div>
      </section>
      <section className="card scroll">
        <table>
          <thead><tr><th>Day</th><th>New accounts</th><th>Running total</th></tr></thead>
          <tbody>
            {[...rows].reverse().map((s) => (
              <tr key={s.day}><td>{day(s.day)}</td><td>{s.n}</td><td className="muted">{s.running}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
