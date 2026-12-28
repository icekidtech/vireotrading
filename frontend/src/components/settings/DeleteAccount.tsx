"use client";

import { useActionState, useState } from "react";
import { deleteAccountAction } from "@/app/(app)/settings/actions";
import { PasswordField } from "@/components/PasswordField";
import { SubmitButton } from "@/components/SubmitButton";
import type { FormState } from "@/lib/schemas";
import styles from "./settings.module.css";

/** Deleting the account: out of the way until asked for, then plain about what it does, and it asks for the password. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(deleteAccountAction, {});

  if (!open) {
    return (
      <button type="button" className={`button buttonQuiet ${styles.danger}`} onClick={() => setOpen(true)}>
        Delete my account
      </button>
    );
  }

  return (
    <form action={action} className={`${styles.form} ${styles.confirm}`} noValidate>
      <p className={styles.warning}>This cannot be undone. Deleting your account removes, for good:</p>
      <ul className={styles.list}>
        <li>your profile and sign-in,</li>
        <li>your drawings, indicators, watchlist and saved playbooks,</li>
        <li>your messages and feedback to the team.</li>
      </ul>
      <PasswordField name="password" label="Your password" autoComplete="current-password" error={state.fieldErrors?.password} />
      <div className="field">
        <label className={styles.check}>
          <input type="checkbox" name="confirm" required aria-invalid={state.fieldErrors?.confirm ? true : undefined} />
          <span>I understand that my account and its data will be deleted for good.</span>
        </label>
        {state.fieldErrors?.confirm ? (
          <p className="fieldError" role="alert">
            {state.fieldErrors.confirm}
          </p>
        ) : null}
      </div>
      {state.error ? (
        <p className="fieldError" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className={styles.row}>
        <SubmitButton pendingLabel="Deleting…" className={styles.destroy}>Delete my account for good</SubmitButton>
        <button type="button" className="button buttonQuiet" onClick={() => setOpen(false)}>
          Keep my account
        </button>
      </div>
    </form>
  );
}
