"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { signIn } from "./actions";

export function LoginForm({ welcome, reset }: { welcome: boolean; reset: boolean }) {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="card">
      <p className="mark">Admin sign-in</p>
      <h1>Welcome back</h1>
      <p className="muted">For the team only.</p>
      {welcome ? <p role="status">Your password is saved. Sign in to continue.</p> : null}
      {reset ? <p role="status">Your password is changed. Sign in with the new one.</p> : null}
      <label>
        Email
        <input name="email" type="email" autoComplete="username" maxLength={254} required autoFocus />
      </label>
      <PasswordInput name="password" label="Password" autoComplete="current-password" />
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="button" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="links">
        <Link href="/forgot-password">Forgot your password?</Link>
      </p>
    </form>
  );
}
