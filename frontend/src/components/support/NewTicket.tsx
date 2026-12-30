"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_MESSAGE_LENGTH, MAX_SUBJECT_LENGTH, supportRequest } from "@/lib/support";
import styles from "./support.module.css";

/** Opening a ticket: what it is about, and what is happening. It opens the ticket straight away so the answer can be followed there. */
export function NewTicket({ onCancel }: { onCancel?: () => void }) {
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (subject.trim().length < 3) return setError("Give the ticket a short title, at least 3 letters.");
    if (!body.trim()) return setError("Tell us what is happening.");
    setSending(true);
    setError(null);
    try {
      const created = (await supportRequest("tickets", { subject: subject.trim(), body: body.trim() })) as { id?: string } | null;
      if (created?.id) router.push(`/support/${created.id}`);
      else router.refresh();
    } catch (failure) {
      setError((failure as Error).message);
      setSending(false);
    }
  }

  return (
    <form className={styles.newTicket} onSubmit={submit}>
      <label>
        What do you need help with?
        <input value={subject} maxLength={MAX_SUBJECT_LENGTH} onChange={(event) => setSubject(event.target.value)} placeholder="A short title, for example: My chart will not load" autoFocus />
      </label>
      <label>
        What is happening?
        <textarea value={body} maxLength={MAX_MESSAGE_LENGTH} onChange={(event) => setBody(event.target.value)} placeholder="Tell us what you see, what you expected, and what you have tried." />
      </label>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <div className={styles.newTicketActions}>
        <button type="submit" className="button buttonSmall" disabled={sending}>{sending ? "Opening…" : "Open ticket"}</button>
        {onCancel ? <button type="button" className={styles.linkButton} onClick={onCancel}>Cancel</button> : null}
      </div>
      <p className={styles.quiet}>A person on the team reads every ticket. You can follow the answer here, and we email you when there is one if you are not around.</p>
    </form>
  );
}
