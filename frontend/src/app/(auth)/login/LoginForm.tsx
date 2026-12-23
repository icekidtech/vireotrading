"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { SubmitButton } from "@/components/SubmitButton";
import { TextField } from "@/components/TextField";
import type { FormState } from "@/lib/schemas";
import { loginAction } from "../actions";
import styles from "../auth.module.css";

export function LoginForm({ passwordWasReset = false }: { passwordWasReset?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(loginAction, {});

  return (
    <>
      <div className={styles.heading}>
        <h1 className={styles.title}>Welcome back</h1>
        <p className={styles.subtitle}>Sign in to pick up where you left off.</p>
      </div>
      {passwordWasReset ? (
        <p className={styles.formNotice} role="status">
          Your password was changed. Sign in with the new one.
        </p>
      ) : null}
      <form action={action} className={styles.form} noValidate>
        {state.error ? (
          <p className={styles.formError} role="alert">
            {state.error}
          </p>
        ) : null}
        <TextField
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          defaultValue={state.email}
          error={state.fieldErrors?.email}
        />
        <PasswordField name="password" label="Password" autoComplete="current-password" error={state.fieldErrors?.password} />
        <Link href="/forgot-password" className={styles.forgot}>
          Forgot password?
        </Link>
        <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
      </form>
      <p className={styles.alt}>
        New here? <Link href="/register">Create an account</Link>
      </p>
    </>
  );
}
