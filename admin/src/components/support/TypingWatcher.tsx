"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const LOOK_MS = 3_000;

/**
 * Sits at the end of the open conversation. Every 3 seconds while the tab is on screen it asks whether the person is typing and how many
 * messages there are: it shows "is typing" under the last message while they are, and when the count differs from what the page was drawn
 * with, a message has arrived, so the page reads the conversation again at once (instead of waiting for the slower refresh).
 */
export function TypingWatcher({ id, name, messageCount }: { id: string; name: string; messageCount: number }) {
  const router = useRouter();
  const [typing, setTyping] = useState(false);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    async function look() {
      if (busy || stopped || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const response = await fetch(`/api/support/${id}/pulse`, { cache: "no-store" });
        if (!response.ok || stopped) return;
        const pulse = (await response.json()) as { typing?: boolean; messages?: number };
        setTyping(Boolean(pulse.typing));
        if (typeof pulse.messages === "number" && pulse.messages !== messageCount) router.refresh();
      } catch {
        // Offline for a moment: the next look tries again.
      } finally {
        busy = false;
      }
    }
    void look();
    const timer = setInterval(look, LOOK_MS);
    const visible = () => void look();
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [id, messageCount, router]);

  // When it appears at the bottom it is brought into view, so it is not hidden under the last message.
  useEffect(() => {
    const list = row.current?.parentElement;
    if (typing && list) list.scrollTo({ top: list.scrollHeight });
  }, [typing]);

  if (!typing) return null;
  return (
    <div ref={row} className="msg typing" role="status">
      <span className="avatar small" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
      <div className="bubble">
        <span className="dots" aria-hidden="true"><i /><i /><i /></span>
        <span>{name} is typing…</span>
      </div>
    </div>
  );
}
