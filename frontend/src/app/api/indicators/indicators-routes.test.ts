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
import { DELETE, PATCH } from "./[id]/route";
import { GET, POST } from "./route";

const backend = vi.mocked(backendFetch);
const id = "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01";
const indicator = { id, kind: "moving-average", params: { type: "sma", period: 20, source: "close" }, style: { color: "#f5c542", width: 2, line: "solid" }, visible: true };
const sameSite = { origin: "http://localhost:3000", host: "localhost:3000", "content-type": "application/json" };

const request = (method: string, url: string, init: { headers?: Record<string, string>; body?: unknown } = {}) =>
  new NextRequest(`http://localhost:3000${url}`, { method, headers: init.headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
const ctx = (value: string) => ({ params: Promise.resolve({ id: value }) });

beforeEach(() => {
  cookieValues.clear();
  cookieValues.set(ACCESS_COOKIE, "the-token");
  backend.mockReset();
});

describe("without a session", () => {
  it("every route answers 401 and the backend is never called", async () => {
    cookieValues.clear();
    expect((await GET(request("GET", "/api/indicators"))).status).toBe(401);
    expect((await POST(request("POST", "/api/indicators", { headers: sameSite, body: indicator }))).status).toBe(401);
    expect((await PATCH(request("PATCH", `/api/indicators/${id}`, { headers: sameSite, body: { visible: false } }), ctx(id))).status).toBe(401);
    expect((await DELETE(request("DELETE", `/api/indicators/${id}`, { headers: sameSite }), ctx(id))).status).toBe(401);
    expect(backend).not.toHaveBeenCalled();
  });
});

describe("GET /api/indicators", () => {
  it("passes the user's token on and returns the list, never cached", async () => {
    backend.mockResolvedValue({ status: 200, data: { indicators: [indicator] } });
    const res = await GET(request("GET", "/api/indicators"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ indicators: [indicator] });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(backend.mock.calls[0]![0]).toBe("/indicators");
    expect(backend.mock.calls[0]![1]).toMatchObject({ method: "GET", accessToken: "the-token" });
  });
});

describe("POST /api/indicators", () => {
  it("must come from the app's own pages, as JSON, in the right shape", async () => {
    expect((await POST(request("POST", "/api/indicators", { headers: { "content-type": "application/json" }, body: indicator }))).status).toBe(403); // no origin
    expect((await POST(request("POST", "/api/indicators", { headers: { ...sameSite, origin: "https://evil.example" }, body: indicator }))).status).toBe(403);
    expect((await POST(request("POST", "/api/indicators", { headers: { origin: sameSite.origin, host: sameSite.host, "content-type": "text/plain" }, body: indicator }))).status).toBe(400);
    for (const bad of [{ ...indicator, params: { type: "sma", period: 0, source: "close" } }, { ...indicator, kind: "stochastic" }, { ...indicator, id: "nope" }, { ...indicator, style: { color: "red", width: 2, line: "solid" } }]) {
      expect((await POST(request("POST", "/api/indicators", { headers: sameSite, body: bad }))).status).toBe(400);
    }
    expect(backend).not.toHaveBeenCalled();
  });

  it("passes a good one on, and says the limit in its own words", async () => {
    backend.mockResolvedValue({ status: 201, data: indicator });
    expect((await POST(request("POST", "/api/indicators", { headers: sameSite, body: indicator }))).status).toBe(201);
    backend.mockResolvedValue({ status: 409, data: { message: "internal wording" } });
    const full = await POST(request("POST", "/api/indicators", { headers: sameSite, body: indicator }));
    expect(full.status).toBe(409);
    expect(await full.json()).toEqual({ message: "You can have up to 20 indicators. Remove some to add more." });
  });
});

describe("PATCH and DELETE /api/indicators/[id]", () => {
  it("refuse an id that is not an id, before anything is sent to the backend", async () => {
    expect((await PATCH(request("PATCH", "/api/indicators/x", { headers: sameSite, body: { visible: false } }), ctx("../drawings"))).status).toBe(400);
    expect((await DELETE(request("DELETE", "/api/indicators/x", { headers: sameSite }), ctx("1/../../x"))).status).toBe(400);
    expect(backend).not.toHaveBeenCalled();
  });

  it("need something to change, and pass real changes on", async () => {
    expect((await PATCH(request("PATCH", `/api/indicators/${id}`, { headers: sameSite, body: {} }), ctx(id))).status).toBe(400);
    backend.mockResolvedValue({ status: 200, data: { ...indicator, visible: false } });
    const res = await PATCH(request("PATCH", `/api/indicators/${id}`, { headers: sameSite, body: { visible: false } }), ctx(id));
    expect(res.status).toBe(200);
    expect(backend.mock.calls[0]![0]).toBe(`/indicators/${id}`);
  });

  it("answers 404 in its own words for an indicator that is not there, and 204 when deleted", async () => {
    backend.mockResolvedValue({ status: 404, data: { message: "internal" } });
    const missing = await DELETE(request("DELETE", `/api/indicators/${id}`, { headers: sameSite }), ctx(id));
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ message: "Indicator not found" });
    backend.mockResolvedValue({ status: 204, data: undefined });
    expect((await DELETE(request("DELETE", `/api/indicators/${id}`, { headers: sameSite }), ctx(id))).status).toBe(204);
  });
});
