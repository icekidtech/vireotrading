"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./AiHelper.module.css";

/** Remembered in this browser, so the helper introduces itself once and then leaves people alone. */
const ANSWERED_KEY = "vireo.ai-helper.answered";
/** How long the "where to find it" note stays before the helper leaves by itself. */
const FAREWELL_MS = 9000;

const subscribe = () => () => undefined;
const unanswered = () => {
  try {
    return window.localStorage.getItem(ANSWERED_KEY) === null;
  } catch {
    return true;
  }
};

/** A small bot in the lower left that says hello and offers to take you to AI mode. */
export function AiHelper({ onAccept }: { onAccept: () => void }) {
  // The server cannot know whether this browser has answered, so it renders nothing.
  const fresh = useSyncExternalStore(subscribe, unanswered, () => false);
  const [state, setState] = useState<"asking" | "declined" | "gone">("asking");

  useEffect(() => {
    if (state !== "declined") return;
    const timer = window.setTimeout(() => setState("gone"), FAREWELL_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  const remember = () => {
    try {
      window.localStorage.setItem(ANSWERED_KEY, "1");
    } catch {
      // Storage switched off: it will say hello again next time, which does no harm.
    }
  };

  // `fresh` turns false as soon as the answer is stored, so the farewell is kept on screen by its own state.
  if (state === "gone" || (!fresh && state !== "declined")) return null;

  return (
    <aside className={styles.helper} aria-label="AI helper">
      <div className={styles.bubble} role="status">
        {state === "asking" ? (
          <>
            <p>
              <strong>Hi!</strong> I can help you mark this chart. Want to try AI mode?
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.yes}
                onClick={() => {
                  remember();
                  setState("gone");
                  onAccept();
                }}
              >
                Yes, take me there
              </button>
              <button
                type="button"
                className={styles.no}
                onClick={() => {
                  setState("declined");
                  remember();
                }}
              >
                No thanks
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              No problem. You&apos;ll find <strong>AI mode</strong> at the top of the panel on the right of the chart.
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.no} onClick={() => setState("gone")}>
                Got it
              </button>
            </div>
          </>
        )}
      </div>
      <svg className={styles.bot} width="60" height="60" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 6v8" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="32" cy="6" r="4" fill="var(--accent)" />
        <rect x="9" y="14" width="46" height="38" rx="14" fill="var(--accent)" />
        <rect x="15" y="21" width="34" height="22" rx="10" fill="var(--on-accent)" />
        <circle className={styles.eye} cx="25" cy="31" r="3.5" fill="var(--accent)" />
        <circle className={styles.eye} cx="39" cy="31" r="3.5" fill="var(--accent)" />
        <path d="M26 37.5q6 4 12 0" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="3" y="28" width="6" height="12" rx="3" fill="var(--accent)" />
        <rect x="55" y="28" width="6" height="12" rx="3" fill="var(--accent)" />
        <path d="M22 52h20l-3 8H25z" fill="var(--accent)" />
      </svg>
    </aside>
  );
}
