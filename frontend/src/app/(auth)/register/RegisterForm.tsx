"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { SubmitButton } from "@/components/SubmitButton";
import { TextField } from "@/components/TextField";
import { MIN_PASSWORD_LENGTH, type FormState } from "@/lib/schemas";
import { registerAction } from "../actions";
import styles from "../auth.module.css";

export function RegisterForm() {
  const [state, action] = useActionState<FormState, FormData>(registerAction, {});

  return (
    <>
      <div className={styles.heading}>
        <h1 className={styles.title}>Create your account</h1>
        <p className={styles.subtitle}>It takes a minute. Use at least {MIN_PASSWORD_LENGTH} characters for your password.</p>
      </div>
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
        <PasswordField name="password" label="Password" autoComplete="new-password" error={state.fieldErrors?.password} />
        <PasswordField
          name="confirmPassword"
          label="Confirm password"
          autoComplete="new-password"
          error={state.fieldErrors?.confirmPassword}
        />
        <SubmitButton pendingLabel="Creating account…">Create account</SubmitButton>
      </form>
      <p className={styles.alt}>
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </>
  );
}
