"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reads the page again now and then, so new tickets and messages appear. What is being typed is kept. */
export function Refresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => window.clearInterval(timer);
  }, [router, seconds]);
  return null;
}
