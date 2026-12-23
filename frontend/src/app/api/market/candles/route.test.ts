import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieValues = new Map<string, string>();
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined) }) }));
vi.mock("@/lib/backend", async () => {
  const actual = await vi.importActual<typeof import("@/lib/backend")>("@/lib/backend");
  return { ...actual, backendFetch: vi.fn() };
});

import { backendFetch } from "@/lib/backend";
import { ACCESS_COOKIE } from "@/lib/session-cookies";
import { GET } from "./route";

const backend = vi.mocked(backendFetch);
const call = (query: string, headers: Record<string, string> = {}) => GET(new NextRequest(`http://localhost/api/market/candles?${query}`, { headers }));
const good = { symbol: "XAUUSD", timeframe: "15m", candles: [{ time: 1, open: 1, high: 2, low: 0, close: 1 }], stale: false, fetchedAt: 5 };

describe("GET /api/market/candles", () => {
  beforeEach(() => {
    cookieValues.clear();
    backend.mockReset();
  });

  it("answers 401 without a session, and never calls the backend", async () => {
    const res = await call("symbol=XAUUSD&timeframe=15m");
    expect(res.status).toBe(401);
    expect(backend).not.toHaveBeenCalled();
  });

  it("refuses a bad request before the backend sees it", async () => {
    cookieValues.set(ACCESS_COOKIE, "token");
    for (const query of ["symbol=XAUUSD", "symbol=XAUUSD&timeframe=2m", "symbol=a/b&timeframe=15m", "symbol=XAUUSD&timeframe=15m&limit=99999"]) {
      expect((await call(query)).status).toBe(400);
    }
    expect(backend).not.toHaveBeenCalled();
  });

  it("passes the signed-in user's token and the visitor's IP to the backend, and returns the candles", async () => {
    cookieValues.set(ACCESS_COOKIE, "the-access-token");
    backend.mockResolvedValue({ status: 200, data: good });

    const res = await call("symbol=XAUUSD&timeframe=15m&limit=50&before=1700000000", { "x-forwarded-for": "203.0.113.9" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(good);
    expect(res.headers.get("cache-control")).toBe("private, no-store");

    const [path, options] = backend.mock.calls[0]!;
    expect(path).toBe("/market/candles?symbol=XAUUSD&timeframe=15m&limit=50&before=1700000000");
    expect(options).toMatchObject({ accessToken: "the-access-token", clientIp: "203.0.113.9" });
  });

  it("drops fields the chart does not use", async () => {
    cookieValues.set(ACCESS_COOKIE, "t");
    backend.mockResolvedValue({ status: 200, data: { ...good, internalNote: "secret", providerKey: "abc" } });
    const body = await (await call("symbol=XAUUSD&timeframe=15m")).json();
    expect(body).not.toHaveProperty("internalNote");
    expect(body).not.toHaveProperty("providerKey");
  });

  it("answers in its own words, never repeating what the backend or a provider said", async () => {
    cookieValues.set(ACCESS_COOKIE, "t");
    backend.mockResolvedValue({ status: 503, data: { message: "Twelve Data key ABC is invalid" } });
    const res = await call("symbol=XAUUSD&timeframe=15m");
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("ABC");

    backend.mockResolvedValue({ status: 404, data: null });
    expect((await call("symbol=XAUUSD&timeframe=15m")).status).toBe(404);
    backend.mockResolvedValue({ status: 401, data: null });
    expect((await call("symbol=XAUUSD&timeframe=15m")).status).toBe(401);
    backend.mockResolvedValue({ status: 429, data: null });
    expect((await call("symbol=XAUUSD&timeframe=15m")).status).toBe(429);
    backend.mockResolvedValue({ status: 500, data: null });
    expect((await call("symbol=XAUUSD&timeframe=15m")).status).toBe(503);
  });

  it("does not pass on a reply that is not candles", async () => {
    cookieValues.set(ACCESS_COOKIE, "t");
    backend.mockResolvedValue({ status: 200, data: { candles: "nonsense" } });
    expect((await call("symbol=XAUUSD&timeframe=15m")).status).toBe(502);
  });
});
