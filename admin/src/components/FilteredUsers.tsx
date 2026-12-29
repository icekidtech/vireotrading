import Link from "next/link";
import { ListFooter } from "@/components/ListFooter";
import { UsersTable } from "@/components/UsersTable";
import { read, requirePermission } from "@/lib/api";
import { pageNumber } from "@/lib/format";
import type { Account, Page } from "@/lib/types";

const SIZES = ["25", "50", "100"];

/**
 * A page that lists one group of accounts in full (the suspended ones, the ones who joined this week): the same table, search and
 * footer as the main list, with the group fixed by `filter`. Opened from the cards on the users page.
 */
export async function FilteredUsers({
  searchParams,
  filter,
  title,
  intro,
  empty,
  extra,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  filter: "suspended" | "new";
  title: string;
  intro: string;
  empty: string;
  extra?: "active" | "suspended";
}) {
  await requirePermission("users:read");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const pageSize = SIZES.includes(String(params.pageSize)) ? String(params.pageSize) : "25";
  const page = pageNumber(params.page);
  const data = await read<Page & { users: Account[] }>(`/admin/users?${new URLSearchParams({ q, filter, page: String(page), pageSize })}`);

  return (
    <>
      <p><Link href="/users">← Users</Link></p>
      <div className="head">
        <h1>{title}</h1>
        <p className="muted">{data.total.toLocaleString("en-GB")} {data.total === 1 ? "account" : "accounts"}</p>
      </div>
      <p className="muted">{intro}</p>
      <section className="card list" aria-label={title}>
        <div className="toolbar">
          <span />
          <form className="row search" role="search">
            <input name="q" defaultValue={q} placeholder="Search name or email" aria-label="Search name or email" maxLength={100} />
            <input type="hidden" name="pageSize" value={pageSize} />
            <button className="button" type="submit">Search</button>
            {q ? <Link className="button quiet" href={`?pageSize=${pageSize}`}>Clear</Link> : null}
          </form>
        </div>
        <UsersTable users={data.users} extra={extra} empty={q ? "No accounts match." : empty} />
        <ListFooter page={page} total={data.total} pageSize={data.pageSize} />
      </section>
    </>
  );
}
