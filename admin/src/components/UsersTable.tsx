import Link from "next/link";
import { when } from "@/lib/format";
import type { Account } from "@/lib/types";

/**
 * The table of accounts, shared by the users list and its two detail lists. `extra` chooses the third column: when each account was last
 * active (the default) or, on the suspended list, since when it has been suspended.
 */
export function UsersTable({ users, extra = "active", empty }: { users: Account[]; extra?: "active" | "suspended"; empty: string }) {
  if (!users.length) return <p className="muted empty">{empty}</p>;
  return (
    <div className="scroll">
      <table className="users">
        <thead>
          <tr>
            <th>Account</th>
            <th>Status</th>
            <th className="wide-only">{extra === "suspended" ? "Suspended since" : "Last active"}</th>
            <th className="wide-only">Joined</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const online = Boolean(u.online);
            return (
              <tr key={u.id}>
                <td>
                  <Link href={`/users/${u.id}`} className="person">
                    <span className="avatar small" aria-hidden="true">{(u.name ?? u.email).trim().charAt(0).toUpperCase()}</span>
                    <span>
                      <span className="who">{u.name ?? u.email}</span>
                      {u.name ? <span className="muted sub">{u.email}</span> : null}
                      <span className="muted sub phone-only">Joined {when(u.createdAt)}</span>
                    </span>
                  </Link>
                </td>
                <td>
                  {online ? <span className="tag good">Online</span> : null}
                  {u.suspendedAt ? <span className="tag bad">Suspended</span> : null}
                  {u.deleteAfter ? <span className="tag bad">Deletion scheduled</span> : null}
                  <span className={u.emailVerifiedAt ? "tag" : "tag warn"}>{u.emailVerifiedAt ? "Verified" : "Unconfirmed"}</span>
                </td>
                <td className="wide-only muted">{extra === "suspended" ? when(u.suspendedAt) : online ? "Now" : when(u.lastSeenAt)}</td>
                <td className="wide-only muted">{when(u.createdAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
