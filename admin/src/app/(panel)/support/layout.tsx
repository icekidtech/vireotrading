import { SupportShell } from "@/components/support/SupportShell";
import { Refresh } from "@/components/Refresh";
import { read, requirePermission } from "@/lib/api";
import type { Conversation } from "@/lib/types";

/** Around every support page: the list of conversations stays put while the one that is open changes beside it. */
export default async function SupportLayout({ children }: { children: React.ReactNode }) {
  await requirePermission("support:read");
  const { conversations, counts } = await read<{ conversations: Conversation[]; counts: Record<string, number> }>("/admin/conversations");
  return (
    <div className="sup-page">
      <Refresh seconds={15} />
      <h1 className="sup-title">Support chat</h1>
      <SupportShell conversations={conversations} counts={counts}>
        {children}
      </SupportShell>
    </div>
  );
}
