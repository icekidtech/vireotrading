"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { markAsked, readState, recordUse, shouldAsk, TOOL_USED, writeState } from "@/lib/feedback-prompt";
import { MAX_MESSAGE_LENGTH, supportRequest, toolLabel } from "@/lib/support";
import { Bot } from "./Bot";
import styles from "./AiHelper.module.css";

/** How long the chart has to be left alone after a use before the question appears. */
const QUIET_MS = 6000;
/** How long an ignored question stays. */
const IGNORED_MS = 20_000;
/** A rating whose comment is never finished is sent without it. */
const COMMENT_MS = 45_000;
const THANKS_MS = 3000;

type Shown = { tool: string; step: "ask" } | { tool: string; step: "comment"; rating: "up" | "down" } | { tool: string; step: "thanks" };

/**
 * The helper asking how a tool went. It asks seldom (see lib/feedback-prompt), never while a tool is picked, never
 * over the chart's full view, and leaves by itself when ignored. `busy` is the chart saying "not now".
 */
export function ToolFeedback({ busy }: { busy: boolean }) {
  const [candidate, setCandidate] = useState<{ tool: string } | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [comment, setComment] = useState("");
  // Someone reading or typing is not ignoring it.
  const [engaged, setEngaged] = useState(false);

  useEffect(() => {
    const onUse = (event: Event) => {
      const tool = (event as CustomEvent<string>).detail;
      const state = recordUse(readState(), tool);
      writeState(state);
      // A new object each time, so that carrying on working starts the quiet wait again.
      setCandidate((current) => (shouldAsk(state, tool, Date.now()) ? { tool } : current && { ...current }));
    };
    window.addEventListener(TOOL_USED, onUse);
    return () => window.removeEventListener(TOOL_USED, onUse);
  }, []);

  useEffect(() => {
    if (!candidate || busy || shown) return;
    const timer = window.setTimeout(() => {
      setCandidate(null);
      const state = readState();
      // One thing at a time: not while the helper's hello is on screen. The next use will offer another chance.
      if (document.querySelector('aside[aria-label="AI helper"]') || !shouldAsk(state, candidate.tool, Date.now())) return;
      writeState(markAsked(state, candidate.tool, Date.now()));
      setComment("");
      setEngaged(false);
      setShown({ tool: candidate.tool, step: "ask" });
    }, QUIET_MS);
    return () => window.clearTimeout(timer);
  }, [candidate, busy, shown]);

  // The rating waiting to be sent, kept where leaving the page can still reach it.
  const unsent = useRef<{ tool: string; rating: "up" | "down"; message?: string } | null>(null);
  const flush = useCallback(() => {
    const feedback = unsent.current;
    if (!feedback) return;
    unsent.current = null;
    // Nothing to tell the person if this fails: they were doing us a favour.
    supportRequest("feedback", { source: "tool", ...feedback }, true).catch(() => undefined);
  }, []);
  useEffect(() => flush, [flush]);

  const finish = useCallback(() => {
    flush();
    setShown((current) => current && { tool: current.tool, step: "thanks" });
  }, [flush]);

  useEffect(() => {
    if (!shown || (engaged && shown.step !== "thanks")) return;
    const wait = shown.step === "ask" ? IGNORED_MS : shown.step === "comment" ? COMMENT_MS : THANKS_MS;
    const timer = window.setTimeout(shown.step === "comment" ? finish : () => setShown(null), wait);
    return () => window.clearTimeout(timer);
  }, [shown, engaged, comment, finish]);

  if (!shown) return null;

  const rate = (rating: "up" | "down") => {
    unsent.current = { tool: shown.tool, rating };
    setEngaged(false);
    setShown({ tool: shown.tool, step: "comment", rating });
  };

  return (
    // Hidden, not removed, while the chart is busy: what was typed is still there afterwards.
    <aside className={styles.helper} aria-label="Tool feedback" hidden={busy}>
      <div className={styles.bubble} onPointerEnter={() => setEngaged(true)} onPointerLeave={() => setEngaged(false)} onFocus={() => setEngaged(true)}>
        {shown.step === "ask" ? (
          <>
            <p role="status">
              How was the <strong>{toolLabel(shown.tool)}</strong> tool?
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.no} onClick={() => rate("up")}>👍 Good</button>
              <button type="button" className={styles.no} onClick={() => rate("down")}>👎 Not great</button>
            </div>
            <div className={styles.quietActions}>
              <button type="button" onClick={() => setShown(null)}>Not now</button>
              <button
                type="button"
                onClick={() => {
                  writeState({ ...readState(), off: true });
                  setShown(null);
                }}
              >
                Don&apos;t ask again
              </button>
            </div>
          </>
        ) : shown.step === "comment" ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              finish();
            }}
          >
            <p>{shown.rating === "up" ? "Good to hear. What do you like?" : "Sorry about that. What went wrong?"}</p>
            <textarea
              className={styles.comment}
              rows={3}
              maxLength={MAX_MESSAGE_LENGTH}
              value={comment}
              aria-label="Your comment (optional)"
              placeholder="Optional"
              onChange={(event) => {
                setComment(event.target.value);
                if (unsent.current) unsent.current.message = event.target.value.trim() || undefined;
              }}
            />
            <div className={styles.actions}>
              <button type="submit" className={styles.yes}>{comment.trim() ? "Send" : "Done"}</button>
            </div>
          </form>
        ) : (
          <p role="status">Thank you! That helps.</p>
        )}
      </div>
      <Bot />
    </aside>
  );
}
