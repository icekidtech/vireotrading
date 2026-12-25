import "server-only";
import { cookies } from "next/headers";
import { backendFetch } from "./backend";
import { getClientIp } from "./dal";
import { playbookDetailSchema, playbookListSchema, type Playbook, type PlaybookSummary } from "./playbooks";
import { ACCESS_COOKIE } from "./session-cookies";

// What the playbook pages read on the server for the signed-in user. Each returns null when the backend cannot answer.

async function get(path: string): Promise<{ status: number; data: unknown } | null> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return null;
  return backendFetch(path, { accessToken, clientIp: await getClientIp() });
}

export async function loadPlaybooks(): Promise<{ playbooks: PlaybookSummary[]; disclaimer: string } | null> {
  const response = await get("/playbooks");
  const parsed = response?.status === 200 ? playbookListSchema.safeParse(response.data) : null;
  return parsed?.success ? parsed.data : null;
}

/** The playbook, or "missing" when there is none with that address, or null when the backend cannot answer. */
export async function loadPlaybook(id: string): Promise<{ playbook: Playbook; disclaimer: string } | "missing" | null> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 60) return "missing";
  const response = await get(`/playbooks/${id}`);
  if (response?.status === 404) return "missing";
  const parsed = response?.status === 200 ? playbookDetailSchema.safeParse(response.data) : null;
  return parsed?.success ? parsed.data : null;
}
