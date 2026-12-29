import type { Metadata } from "next";

export const metadata: Metadata = { title: "Support chat" };

/** Nothing open yet: on a computer the right side says so; on a phone only the list shows. */
export default function SupportPage() {
  return (
    <div className="sup-empty">
      <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 5h16v11H9l-5 4V5Z" />
        <path d="M8 9.5h8M8 12.5h5" />
      </svg>
      <h2>Pick a conversation</h2>
      <p className="muted">Choose one on the left to read it, reply, and see who you are talking to.</p>
    </div>
  );
}
