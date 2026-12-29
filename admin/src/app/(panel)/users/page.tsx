import type { Metadata } from "next";
import Link from "next/link";
import { ListFooter } from "@/components/ListFooter";
import { read, requirePermission } from "@/lib/api";
import { pageNumber, when } from "@/lib/format";
import type { Account, Page, UserStats } from "@/lib/types";

export const metadata: Metadata = { title: "Users" };

const FILTERS = [
  ["all", "All"],
  ["confirmed", "Verified"],
  ["unconfirmed", "Unconfirmed"],
  ["suspended", "Suspended"],
  ["online", "Online now"],
  ["new", "New this week"],
] as const;
const SIZES = ["25", "50", "100"];
const figure = (n: number) => n.toLocaleString("en-GB");

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("users:read");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const filter = FILTERS.some(([value]) => value === params.filter) ? String(params.filter) : "all";
  const pageSize = SIZES.includes(String(params.pageSize)) ? String(params.pageSize) : "25";
  const page = pageNumber(params.page);
  const data = await read<Page & { users: Account[]; stats: UserStats }>(`/admin/users?${new URLSearchParams({ q, filter, page: String(page), pageSize })}`);
  const { stats } = data;

  // A link to the list with only the filter changed: the search and the page size stay, the page starts over.
  const show = (value: string) => `?${new URLSearchParams({ ...(q ? { q } : {}), filter: value, pageSize })}`;
  const cards: [string, number, string, string][] = [
    ["Total users", stats.total, "everyone who has signed up", "all"],
    ["Verified", stats.confirmed, "confirmed their email", "confirmed"],
    ["Unconfirmed", stats.unconfirmed, "not confirmed yet", "unconfirmed"],
    ["Suspended", stats.suspended, "cannot sign in", "suspended"],
    ["Online now", stats.online, "active in the last 5 minutes", "online"],
    ["New this week", stats.newThisWeek, "joined in the last 7 days", "new"],
  ];

  return (
    <>
      <div className="head">
        <h1>Users</h1>
        <p className="muted">{figure(stats.total)} {stats.total === 1 ? "account" : "accounts"}</p>
      </div>

      <section className="stats even" aria-label="Account figures">
        {cards.map(([label, value, note, target]) => (
          <Link key={label} href={show(target)} className={`stat${filter === target && target !== "all" ? " active" : ""}`}>
            <h2>{label}</h2>
            <p className="figure">{figure(value)}</p>
            <p className="muted">{note}</p>
          </Link>
        ))}
      </section>

      <section className="card list" aria-label="Accounts">
        <div className="toolbar">
          <nav className="segments" aria-label="Show">
            {FILTERS.map(([value, label]) => (
              <Link key={value} href={show(value)} aria-current={filter === value ? "true" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
          <form className="row search" role="search">
            <input name="q" defaultValue={q} placeholder="Search name or email" aria-label="Search name or email" maxLength={100} />
            <input type="hidden" name="filter" value={filter} />
            <input type="hidden" name="pageSize" value={pageSize} />
            <button className="button" type="submit">Search</button>
            {q ? <Link className="button quiet" href={show(filter)}>Clear</Link> : null}
          </form>
        </div>

        {params.deleted ? <p role="status">The account was deleted.</p> : null}

        {data.users.length ? (
          <div className="scroll">
            <table className="users">
              <thead>
                <tr><th>Account</th><th>Status</th><th className="wide-only">Last active</th><th className="wide-only">Joined</th></tr>
              </thead>
              <tbody>
                {data.users.map((u) => {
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
                        <span className={u.emailVerifiedAt ? "tag" : "tag warn"}>{u.emailVerifiedAt ? "Verified" : "Unconfirmed"}</span>
                      </td>
                      <td className="wide-only muted">{online ? "Now" : when(u.lastSeenAt)}</td>
                      <td className="wide-only muted">{when(u.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted empty">{q || filter !== "all" ? "No accounts match." : "No accounts yet."}</p>
        )}

        <ListFooter page={page} total={data.total} pageSize={data.pageSize} />
      </section>
    </>
  );
}
