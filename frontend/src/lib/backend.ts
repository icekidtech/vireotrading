import { isIP } from "node:net";
import { getConfig } from "./config";

export interface BackendResponse {
  status: number;
  data: unknown;
}

interface BackendRequest {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  accessToken?: string;
  /** The browser's IP, forwarded so the backend rate-limits the user, not this server. */
  clientIp?: string;
  /** For a call that is slow by nature (the AI); the default suits everything else. */
  timeoutMs?: number;
}

const TIMEOUT_MS = 10_000;

/** First valid address in an X-Forwarded-For value, or undefined. */
export function firstForwardedIp(header: string | null | undefined): string | undefined {
  const first = header?.split(",")[0]?.trim();
  return first && isIP(first) ? first : undefined;
}

/**
 * Calls the NestJS backend. Network failures and timeouts become status 503, so callers handle
 * one shape. Tokens and bodies are never logged.
 */
export async function backendFetch(path: string, request: BackendRequest = {}): Promise<BackendResponse> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (request.body !== undefined) headers["Content-Type"] = "application/json";
  if (request.accessToken) headers.Authorization = `Bearer ${request.accessToken}`;
  if (request.clientIp) headers["X-Forwarded-For"] = request.clientIp;

  try {
    const response = await fetch(new URL(path, getConfig().BACKEND_URL), {
      method: request.method ?? "GET",
      headers,
      body: request.body === undefined ? undefined : JSON.stringify(request.body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(request.timeoutMs ?? TIMEOUT_MS),
    });
    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    return { status: response.status, data };
  } catch {
    return { status: 503, data: null };
  }
}
