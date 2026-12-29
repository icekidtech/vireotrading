import type { Metadata } from "next";
import { requireAdmin } from "@/lib/api";

export const metadata: Metadata = { title: "No access" };

export default async function NoAccessPage() {
  await requireAdmin();
  return (
    <>
      <h1>You do not have access to that</h1>
      <p className="muted">Your account was not given permission for this part of the dashboard. If you need it, ask the super admin.</p>
    </>
  );
}
