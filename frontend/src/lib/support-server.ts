import "server-only";
import { cookies } from "next/headers";
import type { SurveyResponse } from "@/components/survey/Results";
import { backendFetch } from "./backend";
import { getClientIp } from "./dal";
import { ACCESS_COOKIE } from "./session-cookies";
import { chatSchema, inboxSchema, whatsappLink, type ChatMessage, type Inbox } from "./support";

async function get(path: string): Promise<unknown> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return null;
  const response = await backendFetch(path, { accessToken, clientIp: await getClientIp() });
  return response.status === 200 ? response.data : null;
}

/** The person's conversation with the team, or null when the backend cannot answer. */
export async function loadChat(): Promise<ChatMessage[] | null> {
  return chatSchema.safeParse(await get("/support/messages")).data?.messages ?? null;
}

export async function isSupportTeam(): Promise<boolean> {
  return ((await get("/support/me")) as { team?: unknown } | null)?.team === true;
}

export async function loadInbox(): Promise<Inbox | null> {
  return inboxSchema.safeParse(await get("/support/inbox")).data ?? null;
}

export async function loadSurvey(): Promise<SurveyResponse[] | null> {
  return ((await get("/support/survey")) as { responses?: SurveyResponse[] } | null)?.responses ?? null;
}

/** Set with SUPPORT_WHATSAPP. There is no default: a made-up number would send traders to a stranger. */
export const supportWhatsapp = () => whatsappLink(process.env.SUPPORT_WHATSAPP);
