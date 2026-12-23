import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cookieValues = new Map<string, string>();
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined) }) }));

import { ACCESS_COOKIE } from "@/lib/session-cookies";
import { GET } from "./route";

const fetchMock = vi.fn();
const call = (query: string, init: { headers?: Record<string, string>; signal?: AbortSignal } = {}) =>
  GET(new NextRequest(`http://localhost/api/market/stream?${query}`, init));

beforeEach(() => {
  cookieValues.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BACKEND_URL", "http://backend.test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("GET /api/market/stream", () => {
  it("answers 401 without a session, and never calls the backend", async () => {
    expect((await call("symbol=BTCUSD")).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a bad symbol before the backend sees it", async () => {
    cookieValues.set(ACCESS_COOKIE, "t");
    for (const query of ["", "symbol=", "symbol=a/b", "symbol=BTC%0d%0aX-Evil:1", "symbol=" + "A".repeat(30)]) {
      expect((await call(query)).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("opens the backend stream with the user's token and passes it through as an event stream", async () => {
    cookieValues.set(ACCESS_COOKIE, "the-access-token");
    fetchMock.mockResolvedValue(new Response("event: status\ndata: {\"live\":false}\n\n", { status: 200, headers: { "content-type": "text/event-stream" } }));
    const controller = new AbortController();

    const res = await call("symbol=BTCUSD", { headers: { "x-forwarded-for": "203.0.113.9" }, signal: controller.signal });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toContain("no-transform");
    expect(await res.text()).toContain("event: status");

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("http://backend.test/market/stream?symbol=BTCUSD");
    expect(init.headers).toMatchObject({ Authorization: "Bearer the-access-token", Accept: "text/event-stream", "X-Forwarded-For": "203.0.113.9" });
    expect(init.signal).toBeInstanceOf(AbortSignal); // closing the page closes the stream to the backend
  });

  it("answers in its own words when the backend refuses, so the browser stops retrying", async () => {
    cookieValues.set(ACCESS_COOKIE, "t");
    for (const [backend, ours] of [[401, 401], [404, 404], [429, 429], [503, 503], [500, 503]] as const) {
      fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: "Twelve Data key ABC123 is invalid" }), { status: backend }));
      const res = await call("symbol=XAUUSD");
      expect(res.status).toBe(ours);
      expect(await res.text()).not.toContain("ABC123");
    }
  });

  it("answers 503 when the backend cannot be reached", async () => {
    cookieValues.set(ACCESS_COOKIE, "t");
    fetchMock.mockRejectedValue(new Error("connect ECONNREFUSED"));
    expect((await call("symbol=BTCUSD")).status).toBe(503);
  });
});
