import type { Metadata } from "next";
import Link from "next/link";
import { FeedbackReply } from "@/components/FeedbackReply";
import { Icon } from "@/components/icons";
import { ListFooter } from "@/components/ListFooter";
import { HandledButton } from "@/components/Parts";
import { can, read, requirePermission } from "@/lib/api";
import { pageNumber, toolName, when } from "@/lib/format";
import type { FeedbackList } from "@/lib/types";

export const metadata: Metadata = { title: "Feedback" };

const TABS = [
  ["open", "Open"],
  ["handled", "Handled"],
  ["all", "All"],
] as const;
const SIZES = ["25", "50", "100"];
const n = (value: number) => value.toLocaleString("en-GB");

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requirePermission("feedback:read");
  const params = await searchParams;
  const show = TABS.some(([value]) => value === params.show) ? String(params.show) : "open";
  const pageSize = SIZES.includes(String(params.pageSize)) ? String(params.pageSize) : "25";
  const page = pageNumber(params.page);
  const data = await read<FeedbackList>(`/admin/feedback?${new URLSearchParams({ show, page: String(page), pageSize })}`);
  const { stats } = data;
  // Answering feedback is part of handling it, so it needs only the feedback permission. (It is kept on the feedback and is not a support ticket.)
  const canReply = can(admin, "feedback:write");
  const rated = stats.up + stats.down;
  const tools = [...new Set(data.ratings.map((r) => r.tool))]
    .map((tool) => ({ tool, up: data.ratings.find((r) => r.tool === tool && r.rating === "up")?.n ?? 0, down: data.ratings.find((r) => r.tool === tool && r.rating === "down")?.n ?? 0 }))
    .sort((a, b) => b.down - a.down || b.up - a.up);
  const counts: Record<string, number> = { open: stats.open, handled: stats.handled, all: stats.total };
  const tab = (value: string) => `?${new URLSearchParams({ show: value, pageSize })}`;

  return (
    <>
      <div className="head">
        <h1>Feedback</h1>
        <p className="muted">{n(stats.total)} {stats.total === 1 ? "message" : "messages"} in all</p>
      </div>

      <section className="stats four even" aria-label="Feedback figures">
        <div className="stat">
          <h2>Open</h2>
          <p className="figure">{n(stats.open)}</p>
          <p className="muted">waiting for the team</p>
        </div>
        <div className="stat">
          <h2>Handled</h2>
          <p className="figure">{n(stats.handled)}</p>
          <p className="muted">dealt with</p>
        </div>
        <div className="stat">
          <h2>Good ratings</h2>
          <p className="figure">{n(stats.up)}</p>
          <p className="muted">{rated ? `${Math.round((stats.up / rated) * 100)}% of ${n(rated)} ratings` : "no ratings yet"}</p>
        </div>
        <div className="stat">
          <h2>Not good</h2>
          <p className="figure">{n(stats.down)}</p>
          <p className="muted">{rated ? `${Math.round((stats.down / rated) * 100)}% of ${n(rated)} ratings` : "no ratings yet"}</p>
        </div>
      </section>

      <div className="fb-layout">
        <section className="card list" aria-label="Feedback">
          <div className="toolbar">
            <nav className="segments" aria-label="Show">
              {TABS.map(([value, label]) => (
                <Link key={value} href={tab(value)} aria-current={show === value ? "true" : undefined}>
                  {label} <span className="count">{n(counts[value] ?? 0)}</span>
                </Link>
              ))}
            </nav>
          </div>

          {data.feedback.length ? (
            <ul className="fb-list">
              {data.feedback.map((f) => {
                const display = f.name ?? f.email;
                return (
                  <li key={f.id} className={f.handledAt ? "fb-item done" : "fb-item"}>
                    <span className="avatar" aria-hidden="true">{display.trim().charAt(0).toUpperCase()}</span>
                    <div className="fb-body">
                      <div className="fb-top">
                        <Link href={`/users/${f.userId}`} className="who">{display}</Link>
                        {f.name ? <span className="muted">{f.email}</span> : null}
                        <time className="muted" dateTime={f.createdAt}>{when(f.createdAt)}</time>
                      </div>
                      <p className="tags">
                        {f.rating ? (
                          <span className={`tag rating ${f.rating === "up" ? "good" : "bad"}`}>
                            <Icon name={f.rating === "up" ? "thumbup" : "thumbdown"} />
                            {f.rating === "up" ? "Good" : "Not good"}
                          </span>
                        ) : null}
                        {f.tool ? <span className="tag">{toolName(f.tool)}</span> : null}
                        {f.category ? <span className="tag">{toolName(f.category)}</span> : null}
                        <span className="tag muted-tag">{f.source === "tool" ? "From a tool" : "From the form"}</span>
                        {f.repliedAt ? <span className="tag good">Replied</span> : null}
                      </p>
                      {f.message ? <p className="fb-message">{f.message}</p> : <p className="muted">Only a rating, no written message.</p>}
                      {canReply ? <FeedbackReply id={f.id} reply={f.reply} /> : f.reply ? <div className="fb-answer"><strong>Your answer</strong><p>{f.reply}</p></div> : null}
                    </div>
                    <div className="fb-actions">
                      {f.handledAt ? <span className="tag good">Handled</span> : null}
                      {can(admin, "feedback:write") ? <HandledButton kind="feedback" id={f.id} handled={Boolean(f.handledAt)} /> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted empty">{show === "open" ? "Nothing is waiting. Every message has been handled." : show === "handled" ? "Nothing has been handled yet." : "No feedback yet. It appears here when people send it from the chart tools or the support page."}</p>
          )}

          <ListFooter page={page} total={data.total} pageSize={data.pageSize} />
        </section>

        <aside className="card ratings" aria-labelledby="ratings-title">
          <h2 id="ratings-title">Ratings by tool</h2>
          <p className="muted">All time, most disliked first.</p>
          {tools.length ? (
            <ul>
              {tools.map((t) => {
                const total = t.up + t.down;
                return (
                  <li key={t.tool}>
                    <div className="line">
                      <strong>{toolName(t.tool)}</strong>
                      <span className="muted">{t.up} good · {t.down} not good</span>
                    </div>
                    <div className="split" role="img" aria-label={`${t.up} good and ${t.down} not good`}>
                      <span className="up" style={{ width: `${(t.up / total) * 100}%` }} />
                      <span className="down" style={{ width: `${(t.down / total) * 100}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">No tool has been rated yet.</p>
          )}
        </aside>
      </div>
    </>
  );
}
