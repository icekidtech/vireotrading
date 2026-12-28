"use client";

import { useState } from "react";
import { categoryLabel, toolLabel, type Inbox as InboxData } from "@/lib/support";
import { Chat } from "./Chat";
import styles from "./support.module.css";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** What the team reads: conversations to answer, how each tool is rated, and the latest feedback. */
export function Inbox({ inbox }: { inbox: InboxData }) {
  const [open, setOpen] = useState<string | null>(null);
  // Answered since the page loaded, so no longer waiting.
  const [answered, setAnswered] = useState<string[]>([]);
  const ratings = new Map<string, { up: number; down: number }>();
  for (const { tool, rating } of inbox.feedback) {
    if (!tool || !rating) continue;
    const count = ratings.get(tool) ?? { up: 0, down: 0 };
    count[rating] += 1;
    ratings.set(tool, count);
  }

  return (
    <div className={styles.inbox}>
      <section className={styles.card} aria-label="Conversations">
        <h2>Conversations</h2>
        {inbox.threads.length === 0 ? <p className={styles.quiet}>Nobody has written yet.</p> : null}
        {inbox.threads.map((thread) => (
          <div key={thread.userId}>
            <button type="button" className={styles.thread} aria-expanded={open === thread.userId} onClick={() => setOpen(open === thread.userId ? null : thread.userId)}>
              <strong>{thread.email}</strong>
              {thread.fromTeam || answered.includes(thread.userId) ? null : <em>Waiting for an answer</em>}
              <span>{thread.body}</span>
              <time dateTime={thread.createdAt} suppressHydrationWarning>{when(thread.createdAt)}</time>
            </button>
            {open === thread.userId ? <Chat path={`inbox/${thread.userId}`} initial={null} asTeam label={`Conversation with ${thread.email}`} onSent={() => setAnswered((all) => [...all, thread.userId])} /> : null}
          </div>
        ))}
      </section>

      <section className={styles.card} aria-label="Contact form">
        <h2>Contact form</h2>
        {inbox.contacts.length === 0 ? <p className={styles.quiet}>No messages yet.</p> : null}
        <ul className={styles.feedback}>
          {inbox.contacts.map((item) => (
            <li key={item.id}>
              <p className={styles.meta}>
                {item.name} · <a href={`mailto:${item.email}`}>{item.email}</a>
              </p>
              <p>{item.message}</p>
              <p className={styles.quiet}>
                <time dateTime={item.createdAt} suppressHydrationWarning>{when(item.createdAt)}</time>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.card} aria-label="Feedback">
        <h2>Feedback</h2>
        {ratings.size ? (
          <ul className={styles.ratings} aria-label="Ratings by tool, in the feedback below">
            {[...ratings].sort(([, a], [, b]) => b.down - a.down || b.up - a.up).map(([tool, count]) => (
              <li key={tool}>{toolLabel(tool)} <span>👍 {count.up}</span> <span>👎 {count.down}</span></li>
            ))}
          </ul>
        ) : null}
        {inbox.feedback.length === 0 ? <p className={styles.quiet}>No feedback yet.</p> : null}
        <ul className={styles.feedback}>
          {inbox.feedback.map((item) => (
            <li key={item.id}>
              <p className={styles.meta}>
                {[item.rating === "up" ? "👍" : item.rating === "down" ? "👎" : "", item.tool ? toolLabel(item.tool) : "", categoryLabel(item.category)].filter(Boolean).join(" · ")}
              </p>
              {item.message ? <p>{item.message}</p> : null}
              <p className={styles.quiet}>
                {item.email} · <time dateTime={item.createdAt} suppressHydrationWarning>{when(item.createdAt)}</time>
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
