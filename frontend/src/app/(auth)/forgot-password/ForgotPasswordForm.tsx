"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { TextField } from "@/components/TextField";
import type { FormState } from "@/lib/schemas";
import { forgotPasswordAction } from "../actions";
import styles from "../auth.module.css";

export function ForgotPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(forgotPasswordAction, {});

  return (
    <>
      <div className={styles.heading}>
        <h1 className={styles.title}>Forgot your password?</h1>
        <p className={styles.subtitle}>Enter your email and we&apos;ll send you a link to choose a new one.</p>
      </div>
      {state.done ? (
        <p className={styles.formNotice} role="status">
          {state.message}
        </p>
      ) : (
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
          <SubmitButton pendingLabel="Sending…">Send reset link</SubmitButton>
        </form>
      )}
      <p className={styles.alt}>
        <Link href="/login">Back to sign in</Link>
      </p>
    </>
  );
}
