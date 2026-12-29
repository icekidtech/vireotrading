import type { Metadata } from "next";
import Link from "next/link";
import { HandledButton, Pager, Tabs } from "@/components/Parts";
import { can, read, requirePermission } from "@/lib/api";
import { pageNumber, toolName, when } from "@/lib/format";
import type { FeedbackItem, Page } from "@/lib/types";

export const metadata: Metadata = { title: "Feedback" };

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requirePermission("feedback:read");
  const params = await searchParams;
  const show = params.show === "all" ? "all" : "open";
  const page = pageNumber(params.page);
  const data = await read<Page & { feedback: FeedbackItem[]; ratings: { tool: string; rating: "up" | "down"; n: number }[] }>(`/admin/feedback?show=${show}&page=${page}`);
  const tools = [...new Set(data.ratings.map((r) => r.tool))]
    .map((tool) => ({ tool, up: data.ratings.find((r) => r.tool === tool && r.rating === "up")?.n ?? 0, down: data.ratings.find((r) => r.tool === tool && r.rating === "down")?.n ?? 0 }))
    .sort((a, b) => b.down - a.down || b.up - a.up);

  return (
    <>
      <div className="head">
        <h1>Feedback</h1>
        <Tabs current={show} options={[["open", "Open"], ["all", "All"]]} />
      </div>
      {tools.length ? (
        <section className="card scroll">
          <h2>Ratings by tool, all time (most disliked first)</h2>
          <table>
            <thead><tr><th>Tool</th><th>Good</th><th>Not good</th></tr></thead>
            <tbody>{tools.map((t) => <tr key={t.tool}><td>{toolName(t.tool)}</td><td>{t.up}</td><td>{t.down}</td></tr>)}</tbody>
          </table>
        </section>
      ) : null}
      {data.feedback.length === 0 ? <p className="muted">{show === "open" ? "Nothing open." : "No feedback yet."}</p> : null}
      {data.feedback.map((f) => (
        <section key={f.id} className="card">
          <div className="head">
            <p>
              {f.rating ? <span className={`tag ${f.rating === "up" ? "good" : "bad"}`}>{f.rating === "up" ? "Good" : "Not good"}</span> : null}
              {f.tool ? <span className="tag">{toolName(f.tool)}</span> : null}
              {f.category ? <span className="tag">{toolName(f.category)}</span> : null}
              <Link href={`/users/${f.userId}`}>{f.email}</Link> <span className="muted">{when(f.createdAt)}</span>
            </p>
            {can(admin, "feedback:write") ? <HandledButton kind="feedback" id={f.id} handled={Boolean(f.handledAt)} /> : null}
          </div>
          {f.message ? <p className="quote">{f.message}</p> : null}
        </section>
      ))}
      <Pager page={page} total={data.total} pageSize={data.pageSize} query={{ show }} />
    </>
  );
}
