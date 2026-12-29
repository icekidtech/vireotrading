import type { Metadata } from "next";
import { PasswordForm } from "@/components/TeamForms";
import { requireAdmin } from "@/lib/api";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const admin = await requireAdmin();
  return (
    <>
      <h1>Your account</h1>
      <p className="muted">
        {admin.name} · {admin.email} · {admin.isSuper ? "Super admin" : (admin.roleName ?? "Admin")}
      </p>
      <PasswordForm />
    </>
  );
}
