import type { Metadata } from "next";
import Link from "next/link";
import { AcceptForm } from "@/app/accept-invite/AcceptForm";
import { AuthShell } from "@/components/AuthShell";

// The link carries a secret, so this page must not pass it on to anything it links or loads.
export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await searchParams;
  return (
    <AuthShell>
      {typeof token === "string" && token.length >= 20 && token.length <= 200 ? (
        <AcceptForm token={token} mode="reset" />
      ) : (
        <section className="card">
          <h1>This link is not valid</h1>
          <p className="muted">Ask for a new password reset link.</p>
          <p className="links"><Link href="/forgot-password">Send me a new link</Link></p>
        </section>
      )}
    </AuthShell>
  );
}
