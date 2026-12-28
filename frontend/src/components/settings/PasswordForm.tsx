"use client";

import { useActionState, useEffect, useRef } from "react";
import { changePasswordAction } from "@/app/(app)/settings/actions";
import { PasswordField } from "@/components/PasswordField";
import { SubmitButton } from "@/components/SubmitButton";
import { MIN_PASSWORD_LENGTH, type FormState } from "@/lib/schemas";
import styles from "./settings.module.css";

/** Changing the password needs the current one. The fields are emptied once it has worked. */
export function PasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(changePasswordAction, {});
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.done) form.current?.reset();
  }, [state]);

  return (
    <form ref={form} action={action} className={styles.form} noValidate>
      <PasswordField name="currentPassword" label="Current password" autoComplete="current-password" error={state.fieldErrors?.currentPassword} />
      <div className={styles.pair}>
        <PasswordField name="newPassword" label="New password" autoComplete="new-password" error={state.fieldErrors?.newPassword} />
        <PasswordField name="confirmNewPassword" label="Confirm new password" autoComplete="new-password" error={state.fieldErrors?.confirmNewPassword} />
      </div>
      <p className={styles.help}>At least {MIN_PASSWORD_LENGTH} characters. Changing it signs you out everywhere else.</p>
      <div className={styles.row}>
        <SubmitButton pendingLabel="Changing…">Change password</SubmitButton>
        {state.message ? (
          <p className={styles.ok} role="status">
            {state.message}
          </p>
        ) : null}
      </div>
      {state.error ? (
        <p className="fieldError" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
