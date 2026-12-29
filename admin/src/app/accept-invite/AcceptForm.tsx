"use client";

import { useActionState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { acceptInvite } from "./actions";

export function AcceptForm({ token, mode }: { token: string; mode: "invite" | "reset" }) {
  const [error, action, pending] = useActionState(acceptInvite, null);
  return (
    <form action={action} className="card">
      <p className="mark">{mode === "reset" ? "Reset password" : "Welcome to the team"}</p>
      <h1>{mode === "reset" ? "Choose a new password" : "Choose your password"}</h1>
      <p className="muted">Use at least 8 characters. A longer phrase you will remember is stronger than a short complicated one.</p>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="mode" value={mode} />
      <PasswordInput name="password" label="Password" autoComplete="new-password" minLength={8} autoFocus />
      <PasswordInput name="confirmPassword" label="Type it again" autoComplete="new-password" minLength={8} />
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="button" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}
