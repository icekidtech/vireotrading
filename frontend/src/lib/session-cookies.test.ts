import { afterEach, describe, expect, it, vi } from "vitest";
import { accessCookieOptions, parseTokenPair, refreshCookieOptions, sessionCookies } from "./session-cookies";

describe("session cookies", () => {
  it("are httpOnly, site-wide and Lax, so page scripts cannot read them", () => {
    for (const options of [accessCookieOptions(900), refreshCookieOptions()]) {
      expect(options.httpOnly).toBe(true);
      expect(options.sameSite).toBe("lax");
      expect(options.path).toBe("/");
    }
  });

  it("expires the access cookie a little before the token does", () => {
    expect(accessCookieOptions(900).maxAge).toBe(870);
    expect(accessCookieOptions(10).maxAge).toBe(1);
  });

  it("sets both tokens", () => {
    const cookies = sessionCookies({ accessToken: "a", refreshToken: "r", expiresIn: 900 });
    expect(cookies.map((c) => [c.name.replace("__Host-", ""), c.value])).toEqual([
      ["vt_at", "a"],
      ["vt_rt", "r"],
    ]);
  });
});

describe("parseTokenPair", () => {
  it("accepts a backend token response", () => {
    expect(parseTokenPair({ accessToken: "a", refreshToken: "r", expiresIn: 900, user: {} })).toEqual({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 900,
    });
  });

  it.each([null, "x", {}, { accessToken: "a" }, { accessToken: "", refreshToken: "r", expiresIn: 1 }, { accessToken: "a", refreshToken: "r", expiresIn: "900" }])(
    "rejects %j",
    (input) => {
      expect(parseTokenPair(input)).toBeNull();
    },
  );
});

describe("clearing the session", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("repeats the attributes the cookies were set with, so a __Host- cookie is really removed in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    const { clearedSessionCookies, sessionCookies } = await import("./session-cookies");
    const set = sessionCookies({ accessToken: "a", refreshToken: "r", expiresIn: 900 });
    const cleared = clearedSessionCookies();
    expect(cleared.map((c) => c.name)).toEqual(set.map((c) => c.name));
    for (const cookie of cleared) {
      expect(cookie.name.startsWith("__Host-")).toBe(true);
      // Without Secure a browser ignores a change to a __Host- cookie, deletions included.
      expect(cookie.options).toMatchObject({ secure: true, httpOnly: true, path: "/", maxAge: 0 });
      expect(cookie.value).toBe("");
      expect(cookie.options.expires.getTime()).toBe(0);
    }
  });

  it("clears the same two cookies in development, where the names have no prefix", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    const { clearedSessionCookies } = await import("./session-cookies");
    expect(clearedSessionCookies().map((c) => c.name)).toEqual(["vt_at", "vt_rt"]);
  });
});
