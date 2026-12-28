import Link from "next/link";
import { handleAction } from "@/app/actions";

export function Pager({ page, total, pageSize, query }: { page: number; total: number; pageSize: number; query: Record<string, string> }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const link = (to: number) => `?${new URLSearchParams({ ...query, page: String(to) })}`;
  return (
    <div className="row">
      {page > 1 ? <Link className="button quiet" href={link(page - 1)}>Previous</Link> : null}
      <span className="muted">
        Page {page} of {pages} · {total} in all
      </span>
      {page < pages ? <Link className="button quiet" href={link(page + 1)}>Next</Link> : null}
    </div>
  );
}

export function Tabs({ current, options }: { current: string; options: [string, string][] }) {
  return (
    <nav className="row tabs" aria-label="Show">
      {options.map(([value, label]) => (
        <Link key={value} href={`?show=${value}`} aria-current={current === value}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function HandledButton({ kind, id, handled }: { kind: "feedback" | "contacts"; id: string; handled: boolean }) {
  return (
    <form action={handleAction}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="handled" value={String(!handled)} />
      <button className="button quiet" type="submit">
        {handled ? "Reopen" : "Mark handled"}
      </button>
    </form>
  );
}

export function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="bars">
      {rows.map((row) => (
        <li key={row.label}>
          <span>{row.label}</span>
          <b>{row.value}</b>
          <div className="track" aria-hidden="true">
            <span style={{ width: `${(row.value / top) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
