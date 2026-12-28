import { isIP } from "node:net";
import { z } from "zod";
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

/** A short, safe reason for a failed call: BACKEND_URL missing, a timeout, or the network error code (ENOTFOUND, ECONNREFUSED...). */
function describeFailure(error: unknown): string {
  if (error instanceof z.ZodError) return "BACKEND_URL is missing or is not a full address such as https://api.example.com";
  if (error instanceof DOMException && error.name === "TimeoutError") return `no answer within ${TIMEOUT_MS / 1000}s`;
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  return typeof cause?.code === "string" ? cause.code : error instanceof Error ? error.name : "unknown error";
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
  } catch (error) {
    // The caller only learns "503", so the reason is written to the server log here: what failed and where, never a body or token.
    console.error(`Backend call failed: ${request.method ?? "GET"} ${path.split("?")[0]} (${describeFailure(error)})`);
    return { status: 503, data: null };
  }
}
