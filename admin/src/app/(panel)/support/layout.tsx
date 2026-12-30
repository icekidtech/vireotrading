import { SupportShell } from "@/components/support/SupportShell";
import { Refresh } from "@/components/Refresh";
import { read, requirePermission } from "@/lib/api";
import type { Ticket } from "@/lib/types";

/** Around every support page: the list of tickets stays put while the one that is open changes beside it. */
export default async function SupportLayout({ children }: { children: React.ReactNode }) {
  await requirePermission("support:read");
  const { tickets, counts } = await read<{ tickets: Ticket[]; counts: Record<string, number> }>("/admin/tickets");
  return (
    <div className="sup-page">
      <Refresh seconds={15} />
      <h1 className="sup-title">Support tickets</h1>
      <SupportShell tickets={tickets} counts={counts}>
        {children}
      </SupportShell>
    </div>
  );
}
