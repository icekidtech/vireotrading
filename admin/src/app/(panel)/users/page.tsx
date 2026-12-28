import type { Metadata } from "next";
import Link from "next/link";
import { Pager } from "@/components/Parts";
import { read, requireAdmin } from "@/lib/api";
import { pageNumber, when } from "@/lib/format";
import type { Account, Page } from "@/lib/types";

export const metadata: Metadata = { title: "Users" };
const FILTERS = ["all", "admins", "suspended", "unconfirmed"];

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const filter = FILTERS.includes(String(params.filter)) ? String(params.filter) : "all";
  const page = pageNumber(params.page);
  const query = { q, filter };
  const data = await read<Page & { users: Account[] }>(`/admin/users?${new URLSearchParams({ ...query, page: String(page) })}`);

  return (
    <>
      <h1>Users</h1>
      {params.deleted ? <p role="status">The account was deleted.</p> : null}
      <form className="row" role="search">
        <input name="q" defaultValue={q} placeholder="Search name or email" aria-label="Search name or email" />
        <select name="filter" defaultValue={filter} aria-label="Which accounts">
          {FILTERS.map((f) => <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>)}
        </select>
        <button className="button" type="submit">Search</button>
      </form>
      <section className="card scroll">
        {data.users.length ? (
          <table>
            <thead><tr><th>Account</th><th>Status</th><th>Joined</th></tr></thead>
            <tbody>
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <Link href={`/users/${u.id}`}>{u.email}</Link>
                    <div className="muted">{u.name}</div>
                  </td>
                  <td>
                    {u.role === "admin" ? <span className="tag good">Admin</span> : null}
                    {u.suspendedAt ? <span className="tag bad">Suspended</span> : null}
                    <span className="tag">{u.emailVerifiedAt ? "Confirmed" : "Unconfirmed"}</span>
                  </td>
                  <td>{when(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No accounts match.</p>
        )}
      </section>
      <Pager page={page} total={data.total} pageSize={data.pageSize} query={query} />
    </>
  );
}
