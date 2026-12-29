import type { Metadata } from "next";
import { RoleEditor } from "@/components/TeamForms";
import { read, requireSuper } from "@/lib/api";
import type { PermissionInfo, RoleInfo } from "@/lib/types";

export const metadata: Metadata = { title: "Roles" };

export default async function RolesPage() {
  await requireSuper();
  const { roles, permissions } = await read<{ roles: RoleInfo[]; permissions: PermissionInfo[] }>("/admin/roles");
  return (
    <>
      <h1>Roles</h1>
      <p className="muted">A role is a saved set of permissions you can give to several admins, such as Support. Changing a role changes it for everyone who has it, at once.</p>
      <section className="card">
        {roles.length ? roles.map((role) => <RoleEditor key={role.id} role={role} catalog={permissions} />) : <p className="muted">No roles yet.</p>}
      </section>
      <RoleEditor catalog={permissions} />
    </>
  );
}
