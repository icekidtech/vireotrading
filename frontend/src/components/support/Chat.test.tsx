import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TicketThread } from "@/lib/support";
import { Chat } from "./Chat";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));

const thread = (status: "open" | "resolved"): TicketThread => ({
  ticket: { id: "7b0f7f0e-1111-4111-8111-111111111111", number: 12, subject: "My chart will not load", status, createdAt: "2026-12-29T10:00:00Z", resolvedAt: status === "resolved" ? "2026-12-29T12:00:00Z" : null, resolvedBy: status === "resolved" ? "team" : null },
  messages: [
    { id: "m1", fromTeam: false, body: "The chart shows a spinner.", createdAt: "2026-12-29T10:00:00Z" },
    { id: "m2", fromTeam: true, body: "Try a hard refresh.", createdAt: "2026-12-29T10:05:00Z" },
  ],
});

describe("a support ticket on the person's page", () => {
  it("while it is open, shows what was said, a box to write in, and a way to say it is solved", () => {
    const html = renderToString(<Chat ticketId="7b0f7f0e-1111-4111-8111-111111111111" initial={thread("open")} label="Ticket 12" />);
    expect(html).toContain("The chart shows a spinner.");
    expect(html).toContain("Try a hard refresh.");
    expect(html).toContain("Vireo team");
    expect(html).toContain("<textarea");
    expect(html).toContain("This is solved");
    expect(html).not.toContain("Open a new ticket");
  });

  it("once solved, can be read but not written in, and points to a new ticket", () => {
    const html = renderToString(<Chat ticketId="7b0f7f0e-1111-4111-8111-111111111111" initial={thread("resolved")} label="Ticket 12" />);
    expect(html).toContain("The chart shows a spinner.");
    expect(html).toContain("Try a hard refresh.");
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("This is solved");
    expect(html).toContain("This ticket is solved, so it is closed");
    expect(html).toContain("Open a new ticket");
  });
});
