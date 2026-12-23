import type { Metadata } from "next";
import Link from "next/link";
import styles from "../auth.module.css";
import { VerifyEmailForm } from "./VerifyEmailForm";

export const metadata: Metadata = { title: "Confirm email" };

// The link does nothing by itself: confirming needs a button press (a POST). Mail scanners that open
// every link in a message would otherwise use up the link before the person sees it.
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const value = typeof token === "string" ? token : "";

  if (!value) {
    return (
      <>
        <div className={styles.heading}>
          <h1 className={styles.title}>This link isn&apos;t valid</h1>
          <p className={styles.subtitle}>The confirmation link is missing or incomplete. Sign in to request a new one.</p>
        </div>
        <Link href="/login" className="button">
          Sign in
        </Link>
      </>
    );
  }
  return <VerifyEmailForm token={value} />;
}
