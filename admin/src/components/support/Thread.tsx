"use client";

import { useActionState, useEffect, useRef } from "react";
import { noteAction, replyAction, resolveAction, type Result } from "@/app/actions";

const Said = ({ result }: { result: Result }) => (
  <>
    {result.error ? <p className="error" role="alert">{result.error}</p> : null}
    {result.done ? <p className="muted" role="status">{result.done}</p> : null}
  </>
);

/** Keeps the newest message in view: the list starts at the bottom, and follows when more arrive. */
export function MessageList({ children, count }: { children: React.ReactNode; count: number }) {
  const list = useRef<HTMLDivElement>(null);
  // Scrolls the list itself and nothing around it (scrolling an element into view would also move the page and the side panel).
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [count]);
  return (
    <div className="sup-messages" role="log" aria-label="Conversation" ref={list}>
      {children}
    </div>
  );
}

/** Resolve, or Reopen, the conversation. */
export function ResolveButton({ id, resolved }: { id: string; resolved: boolean }) {
  const [result, action, pending] = useActionState(resolveAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="resolved" value={String(!resolved)} />
      <button className={resolved ? "button quiet" : "button"} type="submit" disabled={pending}>
        {resolved ? "Reopen" : "✓ Resolve"}
      </button>
      {result.error ? <p className="error" role="alert">{result.error}</p> : null}
    </form>
  );
}

/** The reply box: Enter sends, Shift+Enter starts a new line. */
export function Composer({ id }: { id: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [result, action, pending] = useActionState(async (previous: Result, data: FormData) => {
    const next = await replyAction(previous, data);
    if (next.done) form.current?.reset();
    return next;
  }, {});
  return (
    <form ref={form} action={action} className="sup-composer">
      <input type="hidden" name="id" value={id} />
      <div className="box">
        <textarea
          name="body"
          rows={1}
          maxLength={2000}
          required
          aria-label="Your reply"
          placeholder="Reply as the Vireo team…"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              form.current?.requestSubmit();
            }
          }}
        />
        <button className="send" type="submit" disabled={pending} aria-label="Send reply">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      </div>
      <p className="muted hint">The person reads this in their support chat. Enter sends, Shift+Enter adds a line.</p>
      <Said result={result.done ? {} : result} />
    </form>
  );
}

/** What the team writes to itself about this conversation. */
export function Notes({ id, notes, canWrite }: { id: string; notes: { id: string; adminEmail: string; body: string; createdAt: string; when: string }[]; canWrite: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const [result, action, pending] = useActionState(async (previous: Result, data: FormData) => {
    const next = await noteAction(previous, data);
    if (next.done) form.current?.reset();
    return next;
  }, {});
  return (
    <section className="sup-card notes" aria-labelledby="notes-title">
      <h2 id="notes-title">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="5" y="10.5" width="14" height="10" rx="2" />
          <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
        </svg>
        Internal notes
      </h2>
      <p className="muted">Only the team sees these. The person never does.</p>
      {notes.length ? (
        <ul className="note-list">
          {notes.map((note) => (
            <li key={note.id}>
              <p>{note.body}</p>
              <span className="muted">{note.adminEmail} · {note.when}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No notes yet.</p>
      )}
      {canWrite ? (
        <form ref={form} action={action} className="stack">
          <input type="hidden" name="id" value={id} />
          <textarea name="body" rows={3} maxLength={2000} required aria-label="New internal note" placeholder="Add an internal note…" />
          <button className="button quiet" type="submit" disabled={pending}>Save internal note</button>
          <Said result={result} />
        </form>
      ) : null}
    </section>
  );
}
