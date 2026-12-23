"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import type { FormState } from "@/lib/schemas";
import { verifyEmailAction } from "../actions";
import styles from "../auth.module.css";

export function VerifyEmailForm({ token }: { token: string }) {
  const [state, action] = useActionState<FormState, FormData>(verifyEmailAction, {});

  if (state.done) {
    return (
      <>
        <div className={styles.heading}>
          <h1 className={styles.title}>Email confirmed</h1>
          <p className={styles.subtitle}>{state.message} You&apos;re all set.</p>
        </div>
        <Link href="/dashboard" className="button">
          Go to the dashboard
        </Link>
      </>
    );
  }

  return (
    <>
      <div className={styles.heading}>
        <h1 className={styles.title}>Confirm your email</h1>
        <p className={styles.subtitle}>One more click to finish confirming your address.</p>
      </div>
      <form action={action} className={styles.form}>
        {state.error ? (
          <p className={styles.formError} role="alert">
            {state.error} <Link href="/login">Sign in to request a new one</Link>
          </p>
        ) : null}
        <input type="hidden" name="token" value={token} />
        <SubmitButton pendingLabel="Confirming…">Confirm email</SubmitButton>
      </form>
    </>
  );
}
