"use client";

import { useActionState } from "react";
import { resendVerificationAction } from "@/app/(auth)/actions";
import type { FormState } from "@/lib/schemas";
import styles from "./VerifyEmailBanner.module.css";

/** A slim bar across the top of the app while the email address is not confirmed. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [state, action, pending] = useActionState<FormState>(resendVerificationAction, {});

  return (
    <div className={styles.banner} role="region" aria-label="Email confirmation">
      <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 7l9 6 9-6" />
      </svg>
      <p className={styles.text}>
        <strong>Confirm your email</strong> to finish setting up <span className={styles.email}>{email}</span>.
        {state.message ? <span className={styles.ok}> {state.message}</span> : null}
        {state.error ? <span className={styles.error}> {state.error}</span> : null}
      </p>
      <form action={action}>
        <button type="submit" className={styles.button} disabled={pending}>
          {pending ? "Sending…" : "Resend email"}
        </button>
      </form>
    </div>
  );
}
