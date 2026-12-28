"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { chatSchema, MAX_MESSAGE_LENGTH, supportRequest, type ChatMessage } from "@/lib/support";
import styles from "./support.module.css";

/** How often an open conversation looks for an answer. */
const POLL_MS = 15_000;

/**
 * One conversation: a trader's with the team (`path` "messages"), or the team's with one trader ("inbox/<id>").
 * `asTeam` says which side is ours.
 */
export function Chat({ path, initial, asTeam = false, label, onSent }: { path: string; initial: ChatMessage[] | null; asTeam?: boolean; label: string; onSent?: () => void }) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const next = chatSchema.parse(await supportRequest(path)).messages;
      setMessages(next);
    } catch {
      // Keeps what is on screen; the next look may work.
    }
  }, [path]);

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

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages?.length]);

  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await supportRequest(path, { body });
      setDraft("");
      onSent?.();
      await load();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={styles.chat}>
      <div className={styles.log} ref={log} role="log" aria-label={label}>
        {messages?.length ? (
          messages.map((message) => (
            <div key={message.id} className={styles.message} data-mine={message.fromTeam === asTeam}>
              <p>{message.body}</p>
              <span>
                {message.fromTeam === asTeam ? "You" : message.fromTeam ? "Vireo team" : "Trader"} · <time dateTime={message.createdAt} suppressHydrationWarning>{new Date(message.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
              </span>
            </div>
          ))
        ) : (
          <p className={styles.quiet}>{messages ? "No messages yet. Say hello: a person on the team reads these, so an answer can take a while." : "Loading the conversation…"}</p>
        )}
      </div>
      <form className={styles.compose} onSubmit={send}>
        <textarea
          className={styles.textarea}
          rows={2}
          maxLength={MAX_MESSAGE_LENGTH}
          value={draft}
          aria-label="Your message"
          placeholder="Write a message"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
          }}
        />
        <button type="submit" className="button buttonSmall" disabled={sending || !draft.trim()}>
          Send
        </button>
      </form>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
    </div>
  );
}
