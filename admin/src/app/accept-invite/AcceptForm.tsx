"use client";

import { useActionState } from "react";
import { acceptInvite } from "./actions";

export function AcceptForm({ token }: { token: string }) {
  const [error, action, pending] = useActionState(acceptInvite, null);
  return (
    <form action={action} className="card">
      <h1>Choose your password</h1>
      <p className="muted">Use at least 8 characters. A longer phrase you will remember is stronger than a short complicated one.</p>
      <input type="hidden" name="token" value={token} />
      <label>
        Password
        <input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
      </label>
      <label>
        Type it again
        <input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
      </label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="button" type="submit" disabled={pending}>
        Save password
      </button>
    </form>
  );
}
