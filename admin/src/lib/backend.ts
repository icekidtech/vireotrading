import { isIP } from "node:net";

export interface BackendResponse {
  status: number;
  data: unknown;
}

export function firstForwardedIp(header: string | null | undefined): string | undefined {
  const first = header?.split(",")[0]?.trim();
  return first && isIP(first) ? first : undefined;
}

/** Calls the API from this server. A network failure is a 503, so callers handle one shape. */
export async function backendFetch(path: string, request: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; accessToken?: string; clientIp?: string } = {}): Promise<BackendResponse> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (request.body !== undefined) headers["Content-Type"] = "application/json";
  if (request.accessToken) headers.Authorization = `Bearer ${request.accessToken}`;
  if (request.clientIp) headers["X-Forwarded-For"] = request.clientIp;
  try {
    if (!process.env.BACKEND_URL) throw new Error("BACKEND_URL is not set");
    const response = await fetch(new URL(path, process.env.BACKEND_URL), {
      method: request.method ?? "GET",
      headers,
      body: request.body === undefined ? undefined : JSON.stringify(request.body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // Not JSON: the status says enough.
    }
    return { status: response.status, data };
  } catch (error) {
    console.error(`Backend call failed: ${request.method ?? "GET"} ${path.split("?")[0]} (${error instanceof Error ? error.message : "unknown"})`);
    return { status: 503, data: null };
  }
}
