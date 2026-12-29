"use client";

import { useActionState } from "react";
import { adminStatusAction, changePasswordAction, deleteRoleAction, inviteAdminAction, saveRoleAction, updateAdminAction, type Result } from "@/app/actions";
import type { PermissionInfo, RoleInfo, TeamAdmin } from "@/lib/types";

const Said = ({ result }: { result: Result }) => (
  <>
    {result.error ? <p className="error" role="alert">{result.error}</p> : null}
    {result.done ? <p className="muted" role="status">{result.done}</p> : null}
  </>
);

/** The ticks. Ticking a "write" also gives its "read" on the server, so the list says so rather than fighting the person ticking. */
function PermissionPicker({ catalog, selected, legend }: { catalog: PermissionInfo[]; selected: string[]; legend: string }) {
  return (
    <fieldset className="perms">
      <legend>{legend}</legend>
      {catalog.map((permission) => (
        <label key={permission.id} className="tick">
          <input type="checkbox" name="permissions" value={permission.id} defaultChecked={selected.includes(permission.id)} />
          <span>
            {permission.description}
            <span className="muted"> ({permission.id})</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function RoleSelect({ roles, value }: { roles: RoleInfo[]; value: string | null }) {
  return (
    <label>
      Role
      <select name="roleId" defaultValue={value ?? ""}>
        <option value="">No role (only the ticks below)</option>
        {roles.map((role) => (
          <option key={role.id} value={role.id}>{role.name}</option>
        ))}
      </select>
    </label>
  );
}

export function InviteForm({ roles, catalog }: { roles: RoleInfo[]; catalog: PermissionInfo[] }) {
  const [result, action, pending] = useActionState(inviteAdminAction, {});
  return (
    <form action={action} className="card wide">
      <h2>Invite an admin</h2>
      <p className="muted">They get an email with a link to choose their own password. You never see or set it.</p>
      <label>
        Name
        <input name="name" autoComplete="off" minLength={2} maxLength={80} required />
      </label>
      <label>
        Email
        <input name="email" type="email" autoComplete="off" maxLength={254} required />
      </label>
      <RoleSelect roles={roles} value={null} />
      <PermissionPicker catalog={catalog} selected={[]} legend="Extra permissions for this person (on top of the role)" />
      <div className="row">
        <button className="button" type="submit" disabled={pending}>Send invitation</button>
      </div>
      <Said result={result} />
    </form>
  );
}

export function AdminEditor({ admin, roles, catalog }: { admin: TeamAdmin; roles: RoleInfo[]; catalog: PermissionInfo[] }) {
  const [saved, save, saving] = useActionState(updateAdminAction, {});
  const [changed, change, changing] = useActionState(adminStatusAction, {});
  const button = (what: string, label: string, style = "quiet") => (
    <button className={`button ${style}`} type="submit" name="what" value={what} disabled={changing}>
      {label}
    </button>
  );
  return (
    <details>
      <summary>Manage</summary>
      <form action={save} className="card" style={{ marginTop: 10 }}>
        <input type="hidden" name="id" value={admin.id} />
        <label>
          Name
          <input name="name" defaultValue={admin.name} minLength={2} maxLength={80} required />
        </label>
        <RoleSelect roles={roles} value={admin.roleId} />
        <PermissionPicker catalog={catalog} selected={admin.extraPermissions} legend="Extra permissions for this person (on top of the role)" />
        <div className="row">
          <button className="button" type="submit" disabled={saving}>Save</button>
        </div>
        <Said result={saved} />
      </form>
      <form action={change} className="row" style={{ marginTop: 10 }}>
        <input type="hidden" name="id" value={admin.id} />
        {button("invite", admin.status === "invited" ? "Send the invitation again" : "Send a new password link")}
        {admin.status === "suspended" ? button("unsuspend", "Lift suspension") : button("suspend", "Suspend", "danger")}
        {button("delete", "Delete", "danger")}
      </form>
      <Said result={changed} />
    </details>
  );
}

export function RoleEditor({ role, catalog }: { role?: RoleInfo; catalog: PermissionInfo[] }) {
  const [saved, save, saving] = useActionState(saveRoleAction, {});
  const [removed, remove, removing] = useActionState(deleteRoleAction, {});
  const form = (
    <form action={save} className="card wide">
      {role ? <input type="hidden" name="id" value={role.id} /> : <h2>New role</h2>}
      <label>
        Role name
        <input name="name" defaultValue={role?.name} minLength={2} maxLength={40} placeholder="For example Support" required />
      </label>
      <PermissionPicker catalog={catalog} selected={role?.permissions ?? []} legend="What this role allows" />
      <div className="row">
        <button className="button" type="submit" disabled={saving}>{role ? "Save role" : "Create role"}</button>
      </div>
      <Said result={saved} />
    </form>
  );
  if (!role) return form;
  return (
    <details>
      <summary>
        {role.name} <span className="muted">· {role.members} {role.members === 1 ? "admin" : "admins"} · {role.permissions.length} permissions</span>
      </summary>
      {form}
      <form action={remove} className="row" style={{ marginTop: 10 }}>
        <input type="hidden" name="id" value={role.id} />
        <button className="button danger" type="submit" disabled={removing}>Delete this role</button>
        <Said result={removed} />
      </form>
    </details>
  );
}

export function PasswordForm() {
  const [result, action, pending] = useActionState(changePasswordAction, {});
  return (
    <form action={action} className="card wide">
      <h2>Change your password</h2>
      <p className="muted">Use at least 12 characters. Your other browsers are signed out when you change it.</p>
      <label>
        Current password
        <input name="currentPassword" type="password" autoComplete="current-password" required />
      </label>
      <label>
        New password
        <input name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
      </label>
      <label>
        Type it again
        <input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
      </label>
      <div className="row">
        <button className="button" type="submit" disabled={pending}>Change password</button>
      </div>
      <Said result={result} />
    </form>
  );
}
