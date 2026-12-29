import type { Metadata } from "next";
import { AuthShell } from "@/components/AuthShell";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { welcome, reset } = await searchParams;
  return (
    <AuthShell>
      <LoginForm welcome={welcome === "1"} reset={reset === "1"} />
    </AuthShell>
  );
}
