"use client";

import { useActionState, useState } from "react";
import { updateNameAction } from "@/app/(app)/settings/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { TextField } from "@/components/TextField";
import { NAME_MAX_LENGTH, type FormState } from "@/lib/schemas";
import styles from "./settings.module.css";

/** The person's full name: shown, with an Edit button that opens it for changing; Save puts it back to being shown. */
export function ProfileForm({ name }: { name: string | null }) {
  // Someone with no name yet is taken straight to typing one.
  const [editing, setEditing] = useState(name === null);
  const [justSaved, setJustSaved] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(async (previous, formData) => {
    const next = await updateNameAction(previous, formData);
    if (next.done) {
      setEditing(false);
      setJustSaved(true);
    }
    return next;
  }, {});
  const shown = state.done && state.name ? state.name : name;

  if (!editing) {
    return (
      <div>
        <div className={styles.nameRow}>
          <div>
            <p className={styles.nameLabel}>Full name</p>
            <p className={styles.nameValue} data-empty={shown ? undefined : "true"}>
              {shown ?? "Not set yet"}
            </p>
          </div>
          <button type="button" className={`button buttonQuiet buttonSmall ${styles.editButton}`} onClick={() => {
              setJustSaved(false);
              setEditing(true);
            }}
            aria-label="Edit your name">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
            </svg>
            Edit
          </button>
        </div>
        {justSaved && state.message ? (
          <p className={styles.ok} role="status" style={{ marginTop: 8 }}>
            {state.message}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form action={action} className={styles.form} noValidate>
      <TextField name="name" label="Full name" autoComplete="name" defaultValue={state.name ?? shown ?? ""} maxLength={NAME_MAX_LENGTH} error={state.fieldErrors?.name} />
      <p className={styles.help}>Your own name, as you would like us to call you. One name or several is fine.</p>
      <div className={styles.row}>
        <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
        {shown !== null ? (
          <button type="button" className="button buttonQuiet" onClick={() => setEditing(false)}>
            Cancel
          </button>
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
