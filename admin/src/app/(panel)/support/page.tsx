import type { Metadata } from "next";
import Link from "next/link";
import { Refresh } from "@/components/Refresh";
import { read, requirePermission } from "@/lib/api";
import { when } from "@/lib/format";
import type { Conversation } from "@/lib/types";

export const metadata: Metadata = { title: "Support chat" };

export default async function SupportPage() {
  await requirePermission("support:read");
  const { conversations } = await read<{ conversations: Conversation[] }>("/admin/conversations");
  return (
    <>
      <Refresh seconds={20} />
      <h1>Support chat</h1>
      <section className="card scroll">
        {conversations.length ? (
          <table>
            <thead><tr><th>Trader</th><th>Last message</th><th>When</th></tr></thead>
            <tbody>
              {conversations.map((c) => (
                <tr key={c.userId}>
                  <td>
                    <Link href={`/support/${c.userId}`}>{c.name ?? c.email}</Link>
                    <div className="muted">{c.email}</div>
                  </td>
                  <td>
                    {c.fromTeam ? <span className="tag">Answered</span> : <span className="tag bad">Waiting</span>}
                    {c.body.slice(0, 140)}
                  </td>
                  <td>{when(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">Nobody has written yet.</p>}
      </section>
    </>
  );
}
