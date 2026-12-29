import type { Metadata } from "next";
import Link from "next/link";
import { ListFooter } from "@/components/ListFooter";
import { UsersTable } from "@/components/UsersTable";
import { read, requirePermission } from "@/lib/api";
import { pageNumber } from "@/lib/format";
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
  // Four are figures only (the list below already has its own tabs). Two lead to a page that lists those accounts in full.
  const cards: { label: string; value: number; note: string; href?: string }[] = [
    { label: "Total users", value: stats.total, note: "everyone who has signed up" },
    { label: "Verified", value: stats.confirmed, note: "confirmed their email" },
    { label: "Unconfirmed", value: stats.unconfirmed, note: "not confirmed yet" },
    { label: "Suspended", value: stats.suspended, note: "cannot sign in", href: "/users/suspended" },
    { label: "Online now", value: stats.online, note: "active in the last 5 minutes" },
    { label: "New this week", value: stats.newThisWeek, note: "joined in the last 7 days", href: "/users/new" },
  ];

  return (
    <>
      <div className="head">
        <h1>Users</h1>
        <p className="muted">{figure(stats.total)} {stats.total === 1 ? "account" : "accounts"}</p>
      </div>

      <section className="stats even" aria-label="Account figures">
        {cards.map(({ label, value, note, href }) =>
          href ? (
            <Link key={label} href={href} className="stat link">
              <h2>{label}</h2>
              <p className="figure">{figure(value)}</p>
              <p className="muted">{note}</p>
              <span className="more" aria-hidden="true">View all →</span>
            </Link>
          ) : (
            <div key={label} className="stat">
              <h2>{label}</h2>
              <p className="figure">{figure(value)}</p>
              <p className="muted">{note}</p>
            </div>
          ),
        )}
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

        <UsersTable users={data.users} empty={q || filter !== "all" ? "No accounts match." : "No accounts yet."} />

        <ListFooter page={page} total={data.total} pageSize={data.pageSize} />
      </section>
    </>
  );
}
