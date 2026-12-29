import type { Metadata } from "next";
import { read, requirePermission } from "@/lib/api";
import { when } from "@/lib/format";
import type { SystemStatus } from "@/lib/types";

export const metadata: Metadata = { title: "System" };

const Row = ({ label, ok, yes = "Working", no = "Not working" }: { label: string; ok: boolean; yes?: string; no?: string }) => (
  <tr>
    <th>{label}</th>
    <td><span className={`tag ${ok ? "good" : "bad"}`}>{ok ? yes : no}</span></td>
  </tr>
);

export default async function SystemPage() {
  await requirePermission("system:read");
  const s = await read<SystemStatus>("/admin/system");
  const set = { yes: "Key set", no: "No key" };
  const hours = Math.floor(s.uptimeSeconds / 3600);
  return (
    <>
      <h1>System</h1>
      <p className="muted">Environment: {s.environment}. Server running for {hours} h {Math.floor(s.uptimeSeconds / 60) % 60} min. A key being set does not mean it still works.</p>
      <div className="grid">
        <section className="card">
          <h2>Core</h2>
          <table><tbody>
            <Row label="Database" ok={s.database} />
            <Row label="Cache" ok={s.cache} />
            <Row label="Email sending" ok={s.email} yes="Set up" no="Not set up" />
            <Row label="Team alert addresses" ok={s.teamEmails > 0} yes={`${s.teamEmails} set`} no="None" />
          </tbody></table>
        </section>
        <section className="card">
          <h2>AI providers</h2>
          <table><tbody>{Object.entries(s.ai).map(([name, ok]) => <Row key={name} label={name} ok={ok} {...set} />)}</tbody></table>
        </section>
        <section className="card">
          <h2>Data</h2>
          <table><tbody>
            {Object.entries(s.marketData).map(([name, ok]) => <Row key={name} label={name} ok={ok} {...set} />)}
            <tr><th>News stored</th><td>{s.news.items}</td></tr>
            <tr><th>News last fetched</th><td>{when(s.news.lastFetchedAt)}</td></tr>
          </tbody></table>
        </section>
      </div>
    </>
  );
}
