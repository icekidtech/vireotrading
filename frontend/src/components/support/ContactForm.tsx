"use client";

import { useState } from "react";
import { MAX_MESSAGE_LENGTH, SUPPORT_EMAIL } from "@/lib/support";
import styles from "./support.module.css";

const EMPTY = { name: "", email: "", message: "", website: "" };

/** For anyone, signed in or not. We answer by email. */
export function ContactForm() {
  const [values, setValues] = useState(EMPTY);
  const [status, setStatus] = useState<{ kind: "sending" | "sent" } | { kind: "failed"; message: string } | null>(null);
  const set = (name: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setValues((current) => ({ ...current, [name]: event.target.value }));
    setStatus(null);
  };

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus({ kind: "sending" });
    const response = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) }).catch(() => null);
    if (response?.ok) {
      setValues(EMPTY);
      setStatus({ kind: "sent" });
    } else {
      const why = response?.status === 429 ? "Too many messages just now." : response?.status === 400 ? "Check your email address and try again." : "Couldn't send your message.";
      setStatus({ kind: "failed", message: `${why} You can also email ${SUPPORT_EMAIL}.` });
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className="field">
        <span className="label">Your name</span>
        <input className="input" name="name" autoComplete="name" required maxLength={100} value={values.name} onChange={set("name")} />
      </label>
      <label className="field">
        <span className="label">Your email, so we can answer</span>
        <input className="input" name="email" type="email" autoComplete="email" required maxLength={254} value={values.email} onChange={set("email")} />
      </label>
      <label className="field">
        <span className="label">How can we help?</span>
        <textarea className={styles.textarea} rows={5} required maxLength={MAX_MESSAGE_LENGTH} value={values.message} onChange={set("message")} />
      </label>
      {/* Hidden from people; a bot fills in every field it finds. */}
      <input className="visually-hidden" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={values.website} onChange={set("website")} />
      <button type="submit" className="button" disabled={status?.kind === "sending"}>
        Send message
      </button>
      {status?.kind === "sent" ? <p className={styles.sent} role="status">Thank you. We will answer by email.</p> : null}
      {status?.kind === "failed" ? <p className={styles.error} role="alert">{status.message}</p> : null}
    </form>
  );
}
