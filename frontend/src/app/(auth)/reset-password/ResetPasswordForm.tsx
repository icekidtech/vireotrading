"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { SubmitButton } from "@/components/SubmitButton";
import { MIN_PASSWORD_LENGTH, type FormState } from "@/lib/schemas";
import { resetPasswordAction } from "../actions";
import styles from "../auth.module.css";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState<FormState, FormData>(resetPasswordAction, {});

  return (
    <>
      <div className={styles.heading}>
        <h1 className={styles.title}>Choose a new password</h1>
        <p className={styles.subtitle}>Use at least {MIN_PASSWORD_LENGTH} characters. You&apos;ll be signed out of every device.</p>
      </div>
      <form action={action} className={styles.form} noValidate>
        {state.error ? (
          <p className={styles.formError} role="alert">
            {state.error} <Link href="/forgot-password">Request a new link</Link>
          </p>
        ) : null}
        <input type="hidden" name="token" value={token} />
        <PasswordField name="password" label="New password" autoComplete="new-password" error={state.fieldErrors?.password} />
        <PasswordField
          name="confirmPassword"
          label="Confirm new password"
          autoComplete="new-password"
          error={state.fieldErrors?.confirmPassword}
        />
        <SubmitButton pendingLabel="Saving…">Save new password</SubmitButton>
      </form>
    </>
  );
}
