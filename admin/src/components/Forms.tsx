"use client";

import { useActionState } from "react";
import { accountAction, replyAction, type Result } from "@/app/actions";

const Said = ({ result }: { result: Result }) => (
  <>
    {result.error ? <p className="error" role="alert">{result.error}</p> : null}
    {result.done ? <p className="muted" role="status">{result.done}</p> : null}
  </>
);

export function AccountActions({ id, email, admin, suspended, confirmed }: { id: string; email: string; admin: boolean; suspended: boolean; confirmed: boolean }) {
  const [result, action, pending] = useActionState(accountAction, {});
  const button = (what: string, label: string, style = "quiet") => (
    <button className={`button ${style}`} type="submit" name="what" value={what} disabled={pending}>
      {label}
    </button>
  );
  return (
    <>
      <form action={action} className="row">
        <input type="hidden" name="id" value={id} />
        {button("sign-out", "Sign out everywhere")}
        {confirmed ? null : button("confirm-email", "Confirm email")}
        {admin ? button("remove-admin", "Remove admin") : button("make-admin", "Make admin")}
        {suspended ? button("unsuspend", "Lift suspension") : admin ? null : button("suspend", "Suspend", "danger")}
      </form>
      {admin ? null : (
        <details>
          <summary className="error">Delete this account</summary>
          <form action={action} className="row" style={{ marginTop: 10 }}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="email" value={email} />
            <label>
              Type {email} to delete the account and everything in it. There is no undo.
              <input name="confirm" autoComplete="off" required />
            </label>
            {button("delete", "Delete forever", "danger")}
          </form>
        </details>
      )}
      <Said result={result} />
    </>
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
