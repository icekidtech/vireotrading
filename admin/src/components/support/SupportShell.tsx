"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { short } from "@/lib/format";
import type { Ticket, TicketStatus } from "@/lib/types";

const LABEL: Record<TicketStatus, string> = { waiting: "Waiting", answered: "Answered", resolved: "Resolved" };
const FILTERS: [string, string][] = [["all", "All tickets"], ["waiting", "Waiting"], ["answered", "Answered"], ["resolved", "Resolved"]];

/**
 * The support inbox: the list of tickets on the left (with a filter and a Refresh button), and whatever is open (or a hint to pick
 * one) beside it. On a phone only one of the two shows at a time: the list, or the open ticket.
 */
export function SupportShell({ tickets, counts, children }: { tickets: Ticket[]; counts: Record<string, number>; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [filter, setFilter] = useState("all");
  const [refreshing, startRefresh] = useTransition();
  const openId = pathname.startsWith("/support/") ? pathname.split("/")[2] : null;
  const shown = filter === "all" ? tickets : tickets.filter((t) => t.status === filter);

  return (
    <div className={openId ? "sup has-thread" : "sup"}>
      <aside className="sup-list" aria-label="Tickets">
        <div className="sup-tools">
          <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Show tickets">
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
            {shown.map((t) => (
              <li key={t.id}>
                <Link href={`/support/${t.id}`} className="sup-item" aria-current={openId === t.id ? "page" : undefined}>
                  <span className="avatar" aria-hidden="true">{(t.name ?? t.email).trim().charAt(0).toUpperCase()}</span>
                  <span className="body">
                    <span className="top">
                      <strong>{t.subject}</strong>
                      <time dateTime={t.updatedAt}>{short(t.updatedAt)}</time>
                    </span>
                    <span className="preview">#{t.number} · {t.name ?? t.email}</span>
                    <span className="preview">{t.fromTeam ? "You: " : ""}{t.body}</span>
                    <span className={`state ${t.status}`}>
                      <span className="dot" aria-hidden="true" />
                      {LABEL[t.status]}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted empty">{tickets.length ? `No ${filter} tickets.` : "No tickets yet. When someone opens a support ticket, it appears here."}</p>
        )}
      </aside>
      <section className="sup-main">{children}</section>
    </div>
  );
}
