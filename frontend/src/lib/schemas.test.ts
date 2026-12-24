import { describe, expect, it } from "vitest";
import { firstForwardedIp } from "./backend";
import { loginSchema, registerSchema, themeSchema } from "./schemas";

describe("registerSchema", () => {
  const ok = { email: "  Trader@Example.com ", password: "correct horse battery", confirmPassword: "correct horse battery", acceptTerms: "on" };

  it("needs the terms box ticked", () => {
    expect(registerSchema.safeParse({ ...ok, acceptTerms: null }).success).toBe(false);
  });

  it("normalises the email", () => {
    expect(registerSchema.parse(ok).email).toBe("trader@example.com");
  });

  it("accepts exactly 8 characters and rejects 7", () => {
    expect(registerSchema.safeParse({ ...ok, password: "abcdefgh", confirmPassword: "abcdefgh" }).success).toBe(true);
    expect(registerSchema.safeParse({ ...ok, password: "abcdefg", confirmPassword: "abcdefg" }).success).toBe(false);
  });

  it("checks only the length: no capital letter, number or symbol is required", () => {
    expect(registerSchema.safeParse({ ...ok, password: "alllowercase", confirmPassword: "alllowercase" }).success).toBe(true);
  });

  it("rejects short passwords, mismatches and bad emails", () => {
    expect(registerSchema.safeParse({ ...ok, password: "short", confirmPassword: "short" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...ok, confirmPassword: "different password" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...ok, email: "nope" }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("does not apply sign-up strength rules, so older passwords still work", () => {
    expect(loginSchema.safeParse({ email: "a@example.com", password: "x" }).success).toBe(true);
  });
});

describe("themeSchema", () => {
  it("accepts the four themes and nothing else", () => {
    for (const theme of ["teal", "navy", "light", "dark"]) expect(themeSchema.safeParse(theme).success).toBe(true);
    for (const bad of ["neon", "", "red; Path=/", "TEAL"]) expect(themeSchema.safeParse(bad).success).toBe(false);
  });
});

describe("firstForwardedIp", () => {
  it("takes the first valid address and ignores junk", () => {
    expect(firstForwardedIp("203.0.113.7, 10.0.0.1")).toBe("203.0.113.7");
    expect(firstForwardedIp("2001:db8::1")).toBe("2001:db8::1");
    expect(firstForwardedIp("not-an-ip")).toBeUndefined();
    expect(firstForwardedIp(null)).toBeUndefined();
  });
});
