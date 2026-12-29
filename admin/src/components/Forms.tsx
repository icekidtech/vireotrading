"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { accountAction, replyAction, type Result } from "@/app/actions";

const Said = ({ result }: { result: Result }) => (
  <>
    {result.error ? <p className="error" role="alert">{result.error}</p> : null}
    {result.done ? <p className="muted" role="status">{result.done}</p> : null}
  </>
);

/** A small drop-down of choices under one button. Closes when one is chosen, on Escape, and on a click anywhere else. */
function Menu({ label, children, disabled }: { label: string; children: React.ReactNode; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => !root.current?.contains(event.target as Node) && setOpen(false);
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="menu" ref={root}>
      <button className="button quiet" type="button" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((value) => !value)}>
        {label}
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="menu-list" role="menu" onClick={() => setOpen(false)}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** What an admin can do to one account, as the buttons in the bar under its heading. Each says in one line what happened. */
export function AccountActions({ id, suspended, confirmed, closing, canWrite, canDelete }: { id: string; suspended: boolean; confirmed: boolean; closing: boolean; canWrite: boolean; canDelete: boolean }) {
  const [result, action, pending] = useActionState(accountAction, {});
  const item = (what: string, label: string, hint: string) => (
    <button className="menu-item" role="menuitem" type="submit" name="what" value={what} disabled={pending}>
      <strong>{label}</strong>
      <span className="muted">{hint}</span>
    </button>
  );
  return (
    <>
      <form action={action} className="row">
        <input type="hidden" name="id" value={id} />
        {canWrite && !confirmed ? (
          <Menu label="Confirm email" disabled={pending}>
            {item("send-confirmation", "Send a confirmation email", "They click the link in it")}
            {item("confirm-email", "Confirm it now", "Mark it confirmed without an email")}
          </Menu>
        ) : null}
        {canWrite ? (
          <button className="button quiet" type="submit" name="what" value="sign-out" disabled={pending}>
            Sign out everywhere
          </button>
        ) : null}
        {canWrite ? (
          suspended ? (
            <button className="button quiet" type="submit" name="what" value="unsuspend" disabled={pending}>Lift suspension</button>
          ) : (
            <button className="button danger" type="submit" name="what" value="suspend" disabled={pending}>Suspend</button>
          )
        ) : null}
        {canDelete && closing ? (
          <button className="button" type="submit" name="what" value="cancel-deletion" disabled={pending}>Cancel deletion</button>
        ) : null}
      </form>
      <Said result={result} />
    </>
  );
}

/** Starting the 30 days. Typing the email is what stops it being a slip. */
export function DeleteAccount({ id, email }: { id: string; email: string }) {
  const [result, action, pending] = useActionState(accountAction, {});
  return (
    <form action={action} className="stack">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="email" value={email} />
      <label>
        Type {email} to confirm
        <input name="confirm" autoComplete="off" required />
      </label>
      <div className="row">
        <button className="button danger" type="submit" name="what" value="delete" disabled={pending}>Schedule deletion in 30 days</button>
      </div>
      <Said result={result} />
    </form>
  );
}

export function ReplyForm({ id }: { id: string }) {
  const [result, action, pending] = useActionState(replyAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <textarea name="body" rows={3} maxLength={2000} required aria-label="Your reply" placeholder="Reply as the Vireo team" />
      <div className="row">
        <button className="button" type="submit" disabled={pending}>
          Send reply
        </button>
        <Said result={result} />
      </div>
    </form>
  );
}
