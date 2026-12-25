"use client";

import { useCallback, useRef, useState } from "react";
import { savePlaybookBookmarksAction } from "@/app/(app)/playbooks/actions";

/** The playbooks the user saved: changed at once on screen, saved to the account, and put back with a message if that fails. */
export function useBookmarks(initial: string[]) {
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState("");
  const current = useRef(initial);

  const toggle = useCallback(async (id: string) => {
    const before = current.current;
    const next = before.includes(id) ? before.filter((x) => x !== id) : [...before, id];
    current.current = next;
    setSaved(next);
    setError("");
    if (!(await savePlaybookBookmarksAction(next))) {
      current.current = before;
      setSaved(before);
      setError("Could not save that. Try again.");
    }
  }, []);

  return { saved, toggle, error };
}
