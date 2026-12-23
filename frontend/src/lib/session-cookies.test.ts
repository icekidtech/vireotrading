import { describe, expect, it } from "vitest";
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
