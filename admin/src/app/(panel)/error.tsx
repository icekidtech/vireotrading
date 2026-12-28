"use client";

export default function PanelError({ reset }: { reset: () => void }) {
  return (
    <>
      <h1>Something went wrong</h1>
      <p className="muted">The server did not answer as expected.</p>
      <div>
        <button className="button" type="button" onClick={reset}>Try again</button>
      </div>
    </>
  );
}
