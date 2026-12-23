"use client";

import { useActionState } from "react";
import { resendVerificationAction } from "@/app/(auth)/actions";
import type { FormState } from "@/lib/schemas";
import styles from "./SendConfirmation.module.css";

/** The button in Settings for asking for a new confirmation email. */
export function SendConfirmation() {
  const [state, action, pending] = useActionState<FormState>(resendVerificationAction, {});

  return (
    <form action={action} className={styles.form}>
      <button type="submit" className="button buttonQuiet buttonSmall" disabled={pending}>
        {pending ? "Sending…" : "Send confirmation email"}
      </button>
      {state.message ? (
        <p className={styles.ok} role="status">
          {state.message}
        </p>
      ) : null}
      {state.error ? (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
