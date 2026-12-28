"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { SubmitButton } from "@/components/SubmitButton";
import { TextField } from "@/components/TextField";
import { MIN_PASSWORD_LENGTH, NAME_MAX_LENGTH, type FormState } from "@/lib/schemas";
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
          name="name"
          label="Full name"
          autoComplete="name"
          defaultValue={state.name}
          maxLength={NAME_MAX_LENGTH}
          error={state.fieldErrors?.name}
        />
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
        <div className="field">
          <label className={styles.consent}>
            <input
              type="checkbox"
              name="acceptTerms"
              required
              defaultChecked={state.accepted}
              aria-invalid={state.fieldErrors?.acceptTerms ? true : undefined}
              aria-describedby={state.fieldErrors?.acceptTerms ? "accept-terms-error" : undefined}
            />
            {/* New tabs, so reading the documents doesn't lose what has been typed. */}
            <span>
              I agree to the{" "}
              <Link href="/terms" target="_blank">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" target="_blank">
                Privacy Policy
              </Link>
              , and I am at least 18.
            </span>
          </label>
          {state.fieldErrors?.acceptTerms ? (
            <p id="accept-terms-error" className="fieldError" role="alert">
              {state.fieldErrors.acceptTerms}
            </p>
          ) : null}
        </div>
        <SubmitButton pendingLabel="Creating account…">Create account</SubmitButton>
      </form>
      <p className={styles.alt}>
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </>
  );
}
