import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieValues = new Map<string, string>();
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined) }) }));
vi.mock("@/lib/backend", async () => {
  const actual = await vi.importActual<typeof import("@/lib/backend")>("@/lib/backend");
  return { ...actual, backendFetch: vi.fn() };
});

import { backendFetch } from "@/lib/backend";
import { DEFAULT_STYLE } from "@/lib/drawings";
import { ACCESS_COOKIE } from "@/lib/session-cookies";
import { DELETE, PATCH } from "./[id]/route";
import { GET, POST } from "./route";

const backend = vi.mocked(backendFetch);
const id = "0b8b2f5e-8f0a-4a39-9c52-5a3f3a1c9e01";
const drawing = { id, symbol: "XAUUSD", kind: "horizontal-line", data: { price: 3600 }, style: DEFAULT_STYLE };
const sameSite = { origin: "http://localhost:3000", host: "localhost:3000", "content-type": "application/json" };

const request = (method: string, url: string, init: { headers?: Record<string, string>; body?: unknown } = {}) =>
  new NextRequest(`http://localhost:3000${url}`, {
    method,
    headers: init.headers,
    body: init.body === undefined ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body),
  });
const ctx = (value: string) => ({ params: Promise.resolve({ id: value }) });

beforeEach(() => {
  cookieValues.clear();
  cookieValues.set(ACCESS_COOKIE, "the-token");
  backend.mockReset();
});

describe("without a session", () => {
  it("every route answers 401 and the backend is never called", async () => {
    cookieValues.clear();
    expect((await GET(request("GET", "/api/drawings?symbol=XAUUSD"))).status).toBe(401);
    expect((await POST(request("POST", "/api/drawings", { headers: sameSite, body: drawing }))).status).toBe(401);
    expect((await PATCH(request("PATCH", `/api/drawings/${id}`, { headers: sameSite, body: { data: { price: 1 } } }), ctx(id))).status).toBe(401);
    expect((await DELETE(request("DELETE", `/api/drawings/${id}`, { headers: sameSite }), ctx(id))).status).toBe(401);
    expect(backend).not.toHaveBeenCalled();
  });
});

describe("GET /api/drawings", () => {
  it("passes the market and the user's token on, and returns the list", async () => {
    backend.mockResolvedValue({ status: 200, data: { drawings: [drawing] } });
    const res = await GET(request("GET", "/api/drawings?symbol=XAUUSD", { headers: { "x-forwarded-for": "203.0.113.9" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ drawings: [drawing] });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const [path, options] = backend.mock.calls[0]!;
    expect(path).toBe("/drawings?symbol=XAUUSD");
    expect(options).toMatchObject({ method: "GET", accessToken: "the-token", clientIp: "203.0.113.9" });
  });

  it("refuses a missing or odd market before the backend sees it", async () => {
    for (const query of ["", "symbol=", "symbol=a/b", "symbol=XAU%26x%3D1"]) {
      expect((await GET(request("GET", `/api/drawings?${query}`))).status).toBe(400);
    }
    expect(backend).not.toHaveBeenCalled();
  });
});

describe("changes only from the app's own pages", () => {
  it("refuses a change with no origin, or from another site, or with the wrong kind of body", async () => {
    const attempts = [
      request("POST", "/api/drawings", { headers: { host: "localhost:3000", "content-type": "application/json" }, body: drawing }),
      request("POST", "/api/drawings", { headers: { ...sameSite, origin: "https://evil.example" }, body: drawing }),
      request("POST", "/api/drawings", { headers: { ...sameSite, origin: "not a url" }, body: drawing }),
    ];
    for (const attempt of attempts) expect((await POST(attempt)).status).toBe(403);
    expect((await DELETE(request("DELETE", `/api/drawings/${id}`, { headers: { host: "localhost:3000" } }), ctx(id))).status).toBe(403);

    const asForm = request("POST", "/api/drawings", { headers: { ...sameSite, "content-type": "text/plain" }, body: JSON.stringify(drawing) });
    expect((await POST(asForm)).status).toBe(400);
    expect(backend).not.toHaveBeenCalled();
  });

  it("trusts the host a proxy reports", async () => {
    backend.mockResolvedValue({ status: 201, data: drawing });
    const behindProxy = { origin: "https://app.example.com", host: "internal:3000", "x-forwarded-host": "app.example.com", "content-type": "application/json" };
    expect((await POST(request("POST", "/api/drawings", { headers: behindProxy, body: drawing }))).status).toBe(201);
  });
});

describe("POST /api/drawings", () => {
  it("passes a good drawing on and returns what was saved", async () => {
    backend.mockResolvedValue({ status: 201, data: { ...drawing, createdAt: "x", updatedAt: "y" } });
    const res = await POST(request("POST", "/api/drawings", { headers: sameSite, body: drawing }));
    expect(res.status).toBe(201);
    const [path, options] = backend.mock.calls[0]!;
    expect(path).toBe("/drawings");
    expect(options).toMatchObject({ method: "POST", body: drawing, accessToken: "the-token" });
  });

  it("refuses a body that is not a drawing, so junk never reaches the backend", async () => {
    backend.mockResolvedValue({ status: 201, data: drawing });
    for (const body of [{}, { ...drawing, data: { price: -1 } }, { ...drawing, style: { ...DEFAULT_STYLE, color: "red" } }, "not json", { ...drawing, userId: "someone-else" }]) {
      const res = await POST(request("POST", "/api/drawings", { headers: sameSite, body }));
      // An unknown extra field is dropped; everything else invalid is a 400.
      if (typeof body === "object" && "userId" in body) expect(res.status).not.toBe(400);
      else expect(res.status).toBe(400);
    }
    const sent = backend.mock.calls.flatMap(([, options]) => JSON.stringify(options?.body ?? ""));
    expect(sent.join("")).not.toContain("someone-else"); // never passed on
  });
});

describe("PATCH and DELETE /api/drawings/[id]", () => {
  it("passes a change on to the right drawing", async () => {
    backend.mockResolvedValue({ status: 200, data: drawing });
    expect((await PATCH(request("PATCH", `/api/drawings/${id}`, { headers: sameSite, body: { data: { price: 3650 } } }), ctx(id))).status).toBe(200);
    expect(backend.mock.calls[0]![0]).toBe(`/drawings/${id}`);
    expect(backend.mock.calls[0]![1]).toMatchObject({ method: "PATCH", body: { data: { price: 3650 } } });
  });

  it("only ever puts a real id into the backend's address", async () => {
    for (const bad of ["abc", "../auth/me", `${id}/../../x`, "%2e%2e"]) {
      expect((await PATCH(request("PATCH", "/api/drawings/x", { headers: sameSite, body: { data: { price: 1 } } }), ctx(bad))).status).toBe(400);
      expect((await DELETE(request("DELETE", "/api/drawings/x", { headers: sameSite }), ctx(bad))).status).toBe(400);
    }
    expect(backend).not.toHaveBeenCalled();
  });

  it("deletes and answers 204 with no body", async () => {
    backend.mockResolvedValue({ status: 204, data: null });
    const res = await DELETE(request("DELETE", `/api/drawings/${id}`, { headers: sameSite }), ctx(id));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });

  it("refuses an empty change", async () => {
    expect((await PATCH(request("PATCH", `/api/drawings/${id}`, { headers: sameSite, body: {} }), ctx(id))).status).toBe(400);
  });
});

describe("answers in its own words", () => {
  it("never repeats what the backend said, but explains the limit", async () => {
    backend.mockResolvedValue({ status: 409, data: { message: "internal detail ABC123" } });
    const full = await POST(request("POST", "/api/drawings", { headers: sameSite, body: drawing }));
    expect(full.status).toBe(409);
    const text = JSON.stringify(await full.json());
    expect(text).toMatch(/drawing limit/);
    expect(text).not.toContain("ABC123");

    backend.mockResolvedValue({ status: 404, data: null });
    expect((await PATCH(request("PATCH", `/api/drawings/${id}`, { headers: sameSite, body: { data: { price: 2 } } }), ctx(id))).status).toBe(404);
    backend.mockResolvedValue({ status: 500, data: { message: "boom" } });
    expect((await GET(request("GET", "/api/drawings?symbol=XAUUSD"))).status).toBe(503);
  });
});
