import type { Metadata } from "next";
import { ProfileForm, OtherBrowsersForm } from "@/components/SettingsForms";
import { PasswordForm } from "@/components/TeamForms";
import { requireAdmin } from "@/lib/api";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const admin = await requireAdmin();
  const access = admin.isSuper ? "Super admin: everything, including the team and roles" : `${admin.roleName ?? "No role"} · ${admin.permissions.length} permissions`;
  return (
    <>
      <h1>Settings</h1>
      <p className="muted">Your own account in the admin dashboard.</p>
      <ProfileForm name={admin.name} email={admin.email} access={access} />
      <PasswordForm />
      <OtherBrowsersForm />
    </>
  );
}
