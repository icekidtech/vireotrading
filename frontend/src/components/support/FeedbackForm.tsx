"use client";

import { useId, useMemo, useState } from "react";
import { Select, type SelectOption } from "@/components/ui/Select";
import { ALL_TOOLS, CATEGORIES, MAX_MESSAGE_LENGTH, supportRequest, toolLabel } from "@/lib/support";
import styles from "./support.module.css";

const EMPTY = { category: "idea", tool: "", rating: "", message: "" };

function toolGroup(tool: string): string {
  if (tool.startsWith("indicator:")) return "Indicators";
  if (tool.startsWith("ai-")) return "AI";
  return "Drawing tools";
}

function Thumb({ down }: { down?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={down ? { transform: "rotate(180deg)" } : undefined}>
      <path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7" />
    </svg>
  );
}

/** Feedback in the product's own controls: a choice of what it is about, the tool it concerns, how it went, and the words. */
export function FeedbackForm() {
  const [values, setValues] = useState(EMPTY);
  const [status, setStatus] = useState<{ kind: "sending" | "sent" } | { kind: "failed"; message: string } | null>(null);
  const base = useId();
  const toolOptions = useMemo<SelectOption[]>(() => [{ value: "", label: "None in particular" }, ...ALL_TOOLS.map((tool) => ({ value: tool, label: toolLabel(tool), group: toolGroup(tool) }))], []);
  const change = (name: keyof typeof EMPTY, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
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
      <div className={styles.field}>
        <span className="label" id={`${base}-about`}>
          What is it about?
        </span>
        <div className={styles.choices} role="radiogroup" aria-labelledby={`${base}-about`}>
          {CATEGORIES.map((category) => (
            <button key={category.id} type="button" role="radio" aria-checked={values.category === category.id} className={styles.choice} onClick={() => change("category", category.id)}>
              {category.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.pair}>
        <div className={styles.field}>
          <span className="label" id={`${base}-tool`}>
            Which tool? (optional)
          </span>
          <Select value={values.tool} onChange={(value) => change("tool", value)} options={toolOptions} labelledBy={`${base}-tool`} />
        </div>
        <div className={styles.field}>
          <span className="label" id={`${base}-rating`}>
            How is it? (optional)
          </span>
          <div className={styles.choices} role="radiogroup" aria-labelledby={`${base}-rating`}>
            <button type="button" role="radio" aria-checked={values.rating === "up"} className={styles.choice} onClick={() => change("rating", values.rating === "up" ? "" : "up")}>
              <Thumb /> Good
            </button>
            <button type="button" role="radio" aria-checked={values.rating === "down"} className={styles.choice} onClick={() => change("rating", values.rating === "down" ? "" : "down")}>
              <Thumb down /> Not good
            </button>
          </div>
        </div>
      </div>

      <label className={styles.field} htmlFor={`${base}-message`}>
        <span className="label">Tell us, in your own words</span>
      </label>
      <textarea id={`${base}-message`} className={styles.textarea} rows={5} required maxLength={MAX_MESSAGE_LENGTH} value={values.message} onChange={(event) => change("message", event.target.value)} placeholder="How do you trade it, and what did you expect to happen?" />

      <button type="submit" className="button" disabled={status?.kind === "sending" || !values.message.trim()}>
        {status?.kind === "sending" ? "Sending…" : "Submit feedback"}
      </button>
      {status?.kind === "sent" ? (
        <p className={styles.sent} role="status">
          Thank you. The team has it.
        </p>
      ) : null}
      {status?.kind === "failed" ? (
        <p className={styles.error} role="alert">
          {status.message}
        </p>
      ) : null}
    </form>
  );
}
