"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MAX_MESSAGE_LENGTH, supportRequest, ticketThreadSchema, type ChatMessage, type TicketThread } from "@/lib/support";
import styles from "./support.module.css";

/** How often, at most, the chat tells the team that the person is typing. */
const TYPING_PING_MS = 3_000;
/** How often an open ticket looks for an answer. */
const POLL_MS = 15_000;
/** The counter of characters left shows when the message is getting long. */
const SHOW_COUNT_FROM = Math.floor(MAX_MESSAGE_LENGTH * 0.8);
const MAX_COMPOSER_HEIGHT = 140;


interface Pending {
  key: string;
  body: string;
}

/** "Today", "Yesterday", or the date: the heading above a day's messages. */
function dayLabel(iso: string): string {
  const day = new Date(iso);
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const difference = Math.round((start(new Date()) - start(day)) / 86_400_000);
  if (difference === 0) return "Today";
  if (difference === 1) return "Yesterday";
  return day.toLocaleDateString(undefined, { dateStyle: "medium" });
}

const dayKey = (iso: string) => new Date(iso).toDateString();
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/**
 * One support ticket: what was said, a box to write in while it is open, and a way to say it is solved. A message just sent shows at once,
 * marked as sending, until the server has it. Answers from the team appear here too (they are given in the admin dashboard). A solved
 * ticket is closed: it can still be read, but nothing more can be written in it, and a new problem is a new ticket.
 */
export function Chat({ ticketId, initial, label }: { ticketId: string; initial: TicketThread | null; label: string }) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[] | null>(initial?.messages ?? null);
  const [status, setStatus] = useState<"open" | "resolved">(initial?.ticket.status ?? "open");
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const lastTyping = useRef(0);
  const sending = pending.length > 0;

  const load = useCallback(async () => {
    try {
      const thread = ticketThreadSchema.parse(await supportRequest(`tickets/${ticketId}`));
      setMessages(thread.messages);
      setStatus(thread.ticket.status);
    } catch {
      // Keeps what is on screen; the next look may work.
    }
  }, [ticketId]);

  useEffect(() => {
    const first = initial === null ? window.setTimeout(load, 0) : undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [initial, load]);

  const total = (messages?.length ?? 0) + pending.length;
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [total]);

  // The box grows with what is typed, up to a limit, then scrolls.
  function resize() {
    const element = box.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, MAX_COMPOSER_HEIGHT)}px`;
  }

  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    const key = `pending-${Date.now()}`;
    setPending([{ key, body }]);
    setDraft("");
    setError(null);
    requestAnimationFrame(resize);
    try {
      await supportRequest(`tickets/${ticketId}/messages`, { body });
      await load();
    } catch (failure) {
      setDraft(body); // nothing is lost: it is back in the box to send again
      setError((failure as Error).message);
      requestAnimationFrame(resize);
    } finally {
      setPending([]);
    }
  }

  // The conversation by day, and by who spoke, so a run of messages from one side shows one name.
  const groups = useMemo(() => {
    const days: { key: string; label: string; runs: { fromTeam: boolean; items: ChatMessage[] }[] }[] = [];
    for (const message of messages ?? []) {
      let day = days.at(-1);
      if (!day || day.key !== dayKey(message.createdAt)) days.push((day = { key: dayKey(message.createdAt), label: dayLabel(message.createdAt), runs: [] }));
      const run = day.runs.at(-1);
      if (run && run.fromTeam === message.fromTeam) run.items.push(message);
      else day.runs.push({ fromTeam: message.fromTeam, items: [message] });
    }
    return days;
  }, [messages]);

  async function markSolved() {
    setError(null);
    try {
      await supportRequest(`tickets/${ticketId}/close`, {});
      setConfirming(false);
      await load();
      router.refresh();
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <div className={styles.chat} data-tall="true">
      <div className={styles.log} ref={log} role="log" aria-label={label} aria-live="polite">
        {messages === null ? <p className={styles.quiet}>Loading the ticket…</p> : null}

        {groups.map((day) => (
          <div key={day.key} className={styles.day}>
            <p className={styles.dayLabel} suppressHydrationWarning>
              <span suppressHydrationWarning>{day.label}</span>
            </p>
            {day.runs.map((run) => {
              const mine = !run.fromTeam;
              return (
                <div key={run.items[0]!.id} className={styles.run} data-mine={mine}>
                  {mine ? null : (
                    <span className={styles.avatar} aria-hidden="true">
                      V
                    </span>
                  )}
                  <div className={styles.bubbles}>
                    <span className={styles.who}>{mine ? "You" : "Vireo team"}</span>
                    {run.items.map((message) => (
                      <div key={message.id} className={styles.message} data-mine={mine}>
                        <p>{message.body}</p>
                        <time dateTime={message.createdAt} suppressHydrationWarning>
                          {clock(message.createdAt)}
                        </time>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ))}

        {pending.map((message) => (
          <div key={message.key} className={styles.run} data-mine="true">
            <div className={styles.bubbles}>
              <div className={styles.message} data-mine="true" data-pending="true">
                <p>{message.body}</p>
                <time>Sending…</time>
              </div>
            </div>
          </div>
        ))}
      </div>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {status === "open" ? (
        <>
        <form className={styles.compose} onSubmit={send}>
          <textarea
            ref={box}
            className={styles.composer}
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH}
            value={draft}
            aria-label="Your message"
            placeholder="Write a message"
            onChange={(event) => {
              setDraft(event.target.value);
              resize();
              // Lets the team see that something is being written: at most once every 3 seconds, only while there is text, and never an error.
              if (event.target.value.trim() && Date.now() - lastTyping.current > TYPING_PING_MS) {
                lastTyping.current = Date.now();
                supportRequest(`tickets/${ticketId}/typing`, {}).catch(() => undefined);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
            }}
          />
          <button type="submit" className={styles.sendButton} disabled={sending || !draft.trim()} aria-label="Send message">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />
            </svg>
          </button>
        </form>
        <p className={styles.hint}>
          Enter to send, Shift and Enter for a new line.
          {draft.length >= SHOW_COUNT_FROM ? <span className={styles.count}>{MAX_MESSAGE_LENGTH - draft.length} left</span> : null}
        </p>
          <div className={styles.closeRow}>
            {confirming ? (
              <>
                <span>Is it solved? It moves to your past tickets, and you cannot write in it any more.</span>
                <button type="button" className={styles.linkButton} onClick={markSolved}>Yes, it is solved</button>
                <button type="button" className={styles.linkButton} onClick={() => setConfirming(false)}>Not yet</button>
              </>
            ) : (
              <button type="button" className={styles.linkButton} onClick={() => setConfirming(true)}>This is solved</button>
            )}
          </div>
        </>
      ) : (
        <div className={styles.solved} role="status">
          <p>This ticket is solved, so it is closed. You can still read it here.</p>
          <p className={styles.quiet}>Need more help? Open a new ticket and tell us what is happening.</p>
          <Link href="/support" className="button buttonSmall">Open a new ticket</Link>
        </div>
      )}
    </div>
  );
}
