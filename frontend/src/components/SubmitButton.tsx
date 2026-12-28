"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ children, pendingLabel, className = "" }: { children: string; pendingLabel: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`button ${className}`.trim()} disabled={pending}>
      {pending ? pendingLabel : children}
    </button>
  );
}
