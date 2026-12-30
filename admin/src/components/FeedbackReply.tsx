"use client";

import { useActionState, useState } from "react";
import { feedbackReplyAction, type Result } from "@/app/actions";

/**
 * Answering one piece of feedback. Feedback is not a support ticket: the answer is kept on the feedback itself and shown to the person under
 * that feedback on their Support page, the feedback is marked handled, and the person is emailed if they are away. Answering again replaces it.
 */
export function FeedbackReply({ id, reply }: { id: string; reply: string | null }) {
  const [open, setOpen] = useState(false);
  const [result, action, pending] = useActionState(async (previous: Result, data: FormData) => {
    const next = await feedbackReplyAction(previous, data);
    if (next.done) setOpen(false);
    return next;
  }, {});

  return (
    <div className="fb-reply">
      {reply && !open ? (
        <div className="fb-answer">
          <strong>Your answer</strong>
          <p>{reply}</p>
        </div>
      ) : null}
      <div className="row">
        <button className="button quiet small" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {reply ? "Edit answer" : "Reply"}
        </button>
        {result.done ? <span className="muted" role="status">{result.done}</span> : null}
      </div>
      {open ? (
        <form action={action} className="stack">
          <input type="hidden" name="id" value={id} />
          <textarea name="body" rows={3} maxLength={1500} required autoFocus defaultValue={reply ?? ""} aria-label="Your answer" placeholder="Write your answer…" />
          <p className="muted hint">The person sees this under their feedback on the Support page, and this feedback is marked handled. They get an email if they are away. It does not start a support ticket.</p>
          <div className="row">
            <button className="button" type="submit" disabled={pending}>{reply ? "Save answer" : "Send answer"}</button>
            <button className="button quiet" type="button" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {result.error ? <p className="error" role="alert">{result.error}</p> : null}
        </form>
      ) : null}
    </div>
  );
}
