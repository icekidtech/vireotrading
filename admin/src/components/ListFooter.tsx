"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const SIZES = [25, 50, 100];

/**
 * Under a list: which rows are shown, Previous and Next, and how many rows to show per page (25, 50 or 100). Everything lives in the address
 * (page and pageSize), so a page can be bookmarked and the back button works; changing the size goes back to the first page.
 */
export function ListFooter({ page, total, pageSize }: { page: number; total: number; pageSize: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const to_ = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    return `${pathname}?${next}`;
  };

  return (
    <div className="listfooter">
      <p className="muted" role="status">
        {total ? `Showing ${from}–${to} of ${total.toLocaleString("en-GB")}` : "Nothing to show"}
      </p>
      <div className="row pager">
        {page > 1 ? <Link className="button quiet" href={to_({ page: String(page - 1) })} scroll>Previous</Link> : <span className="button quiet" aria-disabled="true">Previous</span>}
        <span className="muted">Page {page} of {pages}</span>
        {page < pages ? <Link className="button" href={to_({ page: String(page + 1) })} scroll>Next</Link> : <span className="button" aria-disabled="true">Next</span>}
      </div>
      <label className="persize">
        <span className="muted">Rows per page</span>
        <select value={pageSize} onChange={(event) => router.push(to_({ pageSize: event.target.value, page: "1" }))} aria-label="Rows per page">
          {SIZES.map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
