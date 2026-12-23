"use client";

import { useActionState, useState } from "react";
import { dismissVerifyBannerAction, resendVerificationAction } from "@/app/(auth)/actions";
import type { FormState } from "@/lib/schemas";
import styles from "./VerifyEmailBanner.module.css";

/**
 * A slim bar below the header while the email address is not confirmed. The X closes it for good (saved on
 * the account). The same reminder, and the way to ask for a new link, stay in Settings.
 */
export function VerifyEmailBanner() {
  const [state, action, pending] = useActionState<FormState>(resendVerificationAction, {});
  const [hidden, setHidden] = useState(false);

  async function dismiss() {
    setHidden(true); // gone at once; put back if saving fails
    const saved = await dismissVerifyBannerAction();
    if (!saved) setHidden(false);
  }

  if (hidden) return null;

  return (
    <div className={styles.banner} role="region" aria-label="Email confirmation">
      <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 7l9 6 9-6" />
      </svg>
      <p className={styles.text}>
        <strong>Confirm your email</strong> to finish setting up your account.
        {state.message ? <span className={styles.ok}> {state.message}</span> : null}
        {state.error ? <span className={styles.error}> {state.error}</span> : null}
      </p>
      <form action={action}>
        <button type="submit" className={styles.button} disabled={pending}>
          {pending ? "Sending…" : "Resend email"}
        </button>
      </form>
      <button type="button" className={styles.close} onClick={dismiss} aria-label="Hide this reminder">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
