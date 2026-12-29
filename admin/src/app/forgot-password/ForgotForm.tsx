"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestReset, type ForgotState } from "./actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState<ForgotState, FormData>(requestReset, {});
  if (state.sent) {
    return (
      <section className="card">
        <p className="mark">Check your email</p>
        <h1>Reset link on its way</h1>
        <p className="muted">If that address belongs to an admin account, we have sent a link to choose a new password. It works once and expires in 1 hour. Nothing arrived? Check spam, or ask the super admin.</p>
        <p className="links"><Link href="/login">Back to sign in</Link></p>
      </section>
    );
  }
  return (
    <form action={action} className="card">
      <p className="mark">Reset password</p>
      <h1>Forgot your password?</h1>
      <p className="muted">Enter your admin email and we will send you a link to choose a new one.</p>
      <label>
        Email
        <input name="email" type="email" autoComplete="username" maxLength={254} required autoFocus />
      </label>
      {state.error ? <p className="error" role="alert">{state.error}</p> : null}
      <button className="button" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </button>
      <p className="links"><Link href="/login">Back to sign in</Link></p>
    </form>
  );
}
