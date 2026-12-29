"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

export function LoginForm({ welcome }: { welcome: boolean }) {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="card">
      <h1>Vireo admin</h1>
      <p className="muted">For the team only.</p>
      {welcome ? <p role="status">Your password is saved. Sign in to continue.</p> : null}
      <label>
        Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="button" type="submit" disabled={pending}>
        Sign in
      </button>
    </form>
  );
}
