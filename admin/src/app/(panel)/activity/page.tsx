import type { Metadata } from "next";
import { Pager } from "@/components/Parts";
import { read, requirePermission } from "@/lib/api";
import { pageNumber, when } from "@/lib/format";
import type { ActivityEntry, Page } from "@/lib/types";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("audit:read");
  const page = pageNumber((await searchParams).page);
  const data = await read<Page & { actions: ActivityEntry[] }>(`/admin/activity?page=${page}`);
  return (
    <>
      <h1>Activity</h1>
      <section className="card scroll">
        {data.actions.length ? (
          <table>
            <thead><tr><th>When</th><th>Admin</th><th>Did</th><th>To</th></tr></thead>
            <tbody>{data.actions.map((a) => <tr key={a.id}><td>{when(a.createdAt)}</td><td>{a.adminEmail}</td><td>{a.action}</td><td>{a.target}</td></tr>)}</tbody>
          </table>
        ) : <p className="muted">Nothing yet.</p>}
      </section>
      <Pager page={page} total={data.total} pageSize={data.pageSize} query={{}} />
    </>
  );
}
