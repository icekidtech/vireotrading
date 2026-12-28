"use client";

import { useState } from "react";
import { ALL_TOOLS, CATEGORIES, MAX_MESSAGE_LENGTH, supportRequest, toolLabel } from "@/lib/support";
import styles from "./support.module.css";

const EMPTY = { category: "idea", tool: "", rating: "", message: "" };

export function FeedbackForm() {
  const [values, setValues] = useState(EMPTY);
  const [status, setStatus] = useState<{ kind: "sending" | "sent" } | { kind: "failed"; message: string } | null>(null);
  const set = (name: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLSelectElement | HTMLTextAreaElement>) => {
    setValues((current) => ({ ...current, [name]: event.target.value }));
    setStatus(null);
  };

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus({ kind: "sending" });
    try {
      const { category, tool, rating, message } = values;
      await supportRequest("feedback", { source: "form", category, tool: tool || undefined, rating: rating || undefined, message });
      setValues(EMPTY);
      setStatus({ kind: "sent" });
    } catch (failure) {
      setStatus({ kind: "failed", message: (failure as Error).message });
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className="field">
        <span className="label">What is it about?</span>
        <select className={styles.select} value={values.category} onChange={set("category")}>
          {CATEGORIES.map((category) => (
            <option key={category.id} value={category.id}>{category.label}</option>
          ))}
        </select>
      </label>
      <div className={styles.pair}>
        <label className="field">
          <span className="label">Which tool? (optional)</span>
          <select className={styles.select} value={values.tool} onChange={set("tool")}>
            <option value="">None in particular</option>
            {ALL_TOOLS.map((tool) => (
              <option key={tool} value={tool}>{toolLabel(tool)}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">How is it? (optional)</span>
          <select className={styles.select} value={values.rating} onChange={set("rating")}>
            <option value="">No rating</option>
            <option value="up">👍 Good</option>
            <option value="down">👎 Not good</option>
          </select>
        </label>
      </div>
      <label className="field">
        <span className="label">Tell us, in your own words</span>
        <textarea className={styles.textarea} rows={5} required maxLength={MAX_MESSAGE_LENGTH} value={values.message} onChange={set("message")} placeholder="How do you trade it, and what did you expect to happen?" />
      </label>
      <button type="submit" className="button" disabled={status?.kind === "sending" || !values.message.trim()}>
        Submit feedback
      </button>
      {status?.kind === "sent" ? <p className={styles.sent} role="status">Thank you. The team has it.</p> : null}
      {status?.kind === "failed" ? <p className={styles.error} role="alert">{status.message}</p> : null}
    </form>
  );
}
