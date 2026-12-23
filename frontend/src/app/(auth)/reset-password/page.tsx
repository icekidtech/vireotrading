import type { Metadata } from "next";
import Link from "next/link";
import styles from "../auth.module.css";
import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata: Metadata = { title: "Reset password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const value = typeof token === "string" ? token : "";

  if (!value) {
    return (
      <>
        <div className={styles.heading}>
          <h1 className={styles.title}>This link isn&apos;t valid</h1>
          <p className={styles.subtitle}>The reset link is missing or incomplete. Request a new one to continue.</p>
        </div>
        <Link href="/forgot-password" className="button">
          Request a new link
        </Link>
      </>
    );
  }
  return <ResetPasswordForm token={value} />;
}
