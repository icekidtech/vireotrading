import "server-only";
import { cookies } from "next/headers";
import { backendFetch } from "./backend";
import { getClientIp } from "./dal";
import { ACCESS_COOKIE } from "./session-cookies";
import { myFeedbackSchema, ticketsSchema, ticketThreadSchema, whatsappLink, type MyFeedbackItem, type TicketSummary, type TicketThread } from "./support";

async function get(path: string): Promise<unknown> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return null;
  const response = await backendFetch(path, { accessToken, clientIp: await getClientIp() });
  return response.status === 200 ? response.data : null;
}

/** The person's tickets (open ones first, then past ones), or null when the backend cannot answer. */
export async function loadTickets(): Promise<TicketSummary[] | null> {
  return ticketsSchema.safeParse(await get("/support/tickets")).data?.tickets ?? null;
}

/** One of the person's own tickets with its messages, or null when it is not theirs or the backend cannot answer. */
export async function loadTicket(id: string): Promise<TicketThread | null> {
  return ticketThreadSchema.safeParse(await get(`/support/tickets/${id}`)).data ?? null;
}

/** What the person has sent as feedback, with the team's answers. */
export async function loadMyFeedback(): Promise<MyFeedbackItem[] | null> {
  return myFeedbackSchema.safeParse(await get("/support/feedback")).data?.feedback ?? null;
}

/** Set with SUPPORT_WHATSAPP. There is no default: a made-up number would send traders to a stranger. */
export const supportWhatsapp = () => whatsappLink(process.env.SUPPORT_WHATSAPP);
