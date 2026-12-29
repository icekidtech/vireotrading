"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { short } from "@/lib/format";
import type { Conversation, ConversationStatus } from "@/lib/types";

const LABEL: Record<ConversationStatus, string> = { waiting: "Waiting", answered: "Answered", resolved: "Resolved" };
const FILTERS: [string, string][] = [["all", "All conversations"], ["waiting", "Waiting"], ["answered", "Answered"], ["resolved", "Resolved"]];

/**
 * The support inbox: the list of conversations on the left (with a filter and a Refresh button), and whatever is open (or a hint to pick
 * one) beside it. On a phone only one of the two shows at a time: the list, or the open conversation.
 */
export function SupportShell({ conversations, counts, children }: { conversations: Conversation[]; counts: Record<string, number>; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [filter, setFilter] = useState("all");
  const [refreshing, startRefresh] = useTransition();
  const openId = pathname.startsWith("/support/") ? pathname.split("/")[2] : null;
  const shown = filter === "all" ? conversations : conversations.filter((c) => c.status === filter);

  return (
    <div className={openId ? "sup has-thread" : "sup"}>
      <aside className="sup-list" aria-label="Conversations">
        <div className="sup-tools">
          <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Show conversations">
            {FILTERS.map(([value, label]) => (
              <option key={value} value={value}>{label} ({counts[value] ?? 0})</option>
            ))}
          </select>
          <button className="button" type="button" onClick={() => startRefresh(() => router.refresh())} disabled={refreshing}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={refreshing ? "spin" : undefined}>
              <path d="M20 12a8 8 0 1 1-2.6-5.9" />
              <path d="M20 4v5h-5" />
            </svg>
            Refresh
          </button>
        </div>
        {shown.length ? (
          <ul>
            {shown.map((c) => (
              <li key={c.userId}>
                <Link href={`/support/${c.userId}`} className="sup-item" aria-current={openId === c.userId ? "page" : undefined}>
                  <span className="avatar" aria-hidden="true">{(c.name ?? c.email).trim().charAt(0).toUpperCase()}</span>
                  <span className="body">
                    <span className="top">
                      <strong>{c.name ?? c.email}</strong>
                      <time dateTime={c.createdAt}>{short(c.createdAt)}</time>
                    </span>
                    <span className="preview">{c.fromTeam ? "You: " : ""}{c.body}</span>
                    <span className={`state ${c.status}`}>
                      <span className="dot" aria-hidden="true" />
                      {LABEL[c.status]}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted empty">{conversations.length ? `No ${filter} conversations.` : "No conversations yet. When someone writes in the support chat, it appears here."}</p>
        )}
      </aside>
      <section className="sup-main">{children}</section>
    </div>
  );
}
