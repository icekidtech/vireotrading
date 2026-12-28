"use client";

import { useActionState } from "react";
import { updateNameAction } from "@/app/(app)/settings/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { TextField } from "@/components/TextField";
import { NAME_MAX_LENGTH, type FormState } from "@/lib/schemas";
import styles from "./settings.module.css";

/** The person's full name: one name or several. */
export function ProfileForm({ name }: { name: string | null }) {
  const [state, action] = useActionState<FormState, FormData>(updateNameAction, {});

  return (
    <form action={action} className={styles.form} noValidate>
      <TextField name="name" label="Full name" autoComplete="name" defaultValue={state.name ?? name ?? ""} maxLength={NAME_MAX_LENGTH} error={state.fieldErrors?.name} />
      <p className={styles.help}>Your own name, as you would like us to call you. One name or several is fine.</p>
      <div className={styles.row}>
        <SubmitButton pendingLabel="Saving…">Save name</SubmitButton>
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
