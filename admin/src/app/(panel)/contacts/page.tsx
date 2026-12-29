import type { Metadata } from "next";
import { HandledButton, Pager, Tabs } from "@/components/Parts";
import { can, read, requirePermission } from "@/lib/api";
import { pageNumber, when } from "@/lib/format";
import type { Contact, Page } from "@/lib/types";

export const metadata: Metadata = { title: "Contact form" };

export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requirePermission("contacts:read");
  const params = await searchParams;
  const show = params.show === "all" ? "all" : "open";
  const page = pageNumber(params.page);
  const data = await read<Page & { contacts: Contact[] }>(`/admin/contacts?show=${show}&page=${page}`);
  return (
    <>
      <div className="head">
        <h1>Contact form</h1>
        <Tabs current={show} options={[["open", "Open"], ["all", "All"]]} />
      </div>
      <p className="muted">From the public page, so there may be no account. Answer by email.</p>
      {data.contacts.length === 0 ? <p className="muted">{show === "open" ? "Nothing open." : "No messages yet."}</p> : null}
      {data.contacts.map((c) => (
        <section key={c.id} className="card">
          <div className="head">
            <p>
              <strong>{c.name}</strong> · <a href={`mailto:${encodeURIComponent(c.email)}`}>{c.email}</a> <span className="muted">{when(c.createdAt)}</span>
            </p>
            {can(admin, "contacts:write") ? <HandledButton kind="contacts" id={c.id} handled={Boolean(c.handledAt)} /> : null}
          </div>
          <p className="quote">{c.message}</p>
        </section>
      ))}
      <Pager page={page} total={data.total} pageSize={data.pageSize} query={{ show }} />
    </>
  );
}
