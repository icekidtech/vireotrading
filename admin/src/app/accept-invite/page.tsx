import type { Metadata } from "next";
import { AcceptForm } from "./AcceptForm";

// The link carries a secret, so this page must not pass it on to anything it links or loads.
export const metadata: Metadata = { title: "Choose your password", referrer: "no-referrer" };

export default async function AcceptInvitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await searchParams;
  return (
    <main className="center">
      {typeof token === "string" && token.length >= 20 && token.length <= 200 ? (
        <AcceptForm token={token} />
      ) : (
        <section className="card">
          <h1>This link is not valid</h1>
          <p className="muted">Ask the super admin to send you a new invitation.</p>
        </section>
      )}
    </main>
  );
}
