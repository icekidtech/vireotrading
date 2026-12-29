"use client";

import { useState } from "react";

/** A password box with an eye that shows or hides what was typed. Hidden again whenever the page is left. */
export function PasswordInput({ name, label, autoComplete, minLength, autoFocus }: { name: string; label: string; autoComplete: string; minLength?: number; autoFocus?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <label>
      {label}
      <span className="pw">
        <input name={name} type={shown ? "text" : "password"} autoComplete={autoComplete} minLength={minLength} maxLength={128} required autoFocus={autoFocus} spellCheck={false} autoCapitalize="none" />
        <button type="button" onClick={() => setShown((value) => !value)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown}>
          {shown ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 3l18 18" />
              <path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.2 4.1M6.5 6.6C3.9 8.4 2.5 12 2.5 12s3.5 7 9.5 7c1.7 0 3.2-.5 4.5-1.2" />
              <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </span>
    </label>
  );
}
