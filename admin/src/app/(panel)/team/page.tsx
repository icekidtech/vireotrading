import type { Metadata } from "next";
import { AdminEditor, InviteForm } from "@/components/TeamForms";
import { read, requireSuper } from "@/lib/api";
import { when } from "@/lib/format";
import type { PermissionInfo, RoleInfo, TeamAdmin } from "@/lib/types";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  await requireSuper();
  const [{ admins }, { roles, permissions }] = await Promise.all([read<{ admins: TeamAdmin[] }>("/admin/team"), read<{ roles: RoleInfo[]; permissions: PermissionInfo[] }>("/admin/roles")]);
  return (
    <>
      <h1>Team</h1>
      <p className="muted">Only the super admin sees this page. Super admins are made with a script on a trusted computer, never here.</p>
      <section className="card scroll">
        <table>
          <thead><tr><th>Admin</th><th>Access</th><th>Status</th><th>Last signed in</th><th /></tr></thead>
          <tbody>
            {admins.map((a) => (
              <tr key={a.id}>
                <td>
                  {a.name}
                  <div className="muted">{a.email}</div>
                </td>
                <td>
                  {a.isSuper ? <span className="tag good">Super admin</span> : <span className="tag">{a.roleName ?? "No role"}</span>}
                  {a.isSuper ? <div className="muted">Everything</div> : <div className="muted">{a.permissions.length} permissions</div>}
                </td>
                <td>
                  <span className={`tag ${a.status === "active" ? "good" : a.status === "suspended" ? "bad" : ""}`}>{a.status === "invited" ? "Invited" : a.status === "suspended" ? "Suspended" : "Active"}</span>
                </td>
                <td>{a.lastSignInAt ? when(a.lastSignInAt) : "Never"}</td>
                <td>{a.isSuper ? null : <AdminEditor admin={a} roles={roles} catalog={permissions} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <InviteForm roles={roles} catalog={permissions} />
    </>
  );
}
