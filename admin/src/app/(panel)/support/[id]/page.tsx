import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReplyForm } from "@/components/Forms";
import { Refresh } from "@/components/Refresh";
import { can, read, requirePermission } from "@/lib/api";
import { when } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";

export const metadata: Metadata = { title: "Conversation" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePermission("support:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { person, messages } = await read<{ person: { id: string; email: string; name: string | null }; messages: ChatMessage[] }>(`/admin/conversations/${id}`);
  return (
    <>
      <Refresh seconds={15} />
      <p><Link href="/support">← Support chat</Link></p>
      <div className="head">
        <h1>{person.name ?? person.email}</h1>
        <Link href={`/users/${person.id}`}>View account</Link>
      </div>
      <section className="card">
        <div className="chat" role="log" aria-label="Conversation">
          {messages.map((m) => (
            <div key={m.id} className={m.fromTeam ? "message ours" : "message"}>
              {m.body}
              <small>{m.fromTeam ? "Vireo team" : "Trader"} · {when(m.createdAt)}</small>
            </div>
          ))}
        </div>
        {can(admin, "support:write") ? <ReplyForm id={person.id} /> : <p className="muted">You can read this conversation but not reply to it.</p>}
      </section>
    </>
  );
}
