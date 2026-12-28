import { describe, expect, it } from "vitest";
import { firstForwardedIp } from "./backend";
import { changePasswordSchema, deleteAccountSchema, fullName, loginSchema, NAME_MAX_LENGTH, profileSchema, registerSchema, themeSchema } from "./schemas";

describe("registerSchema", () => {
  const ok = { name: "Ada Lovelace", email: "  Trader@Example.com ", password: "correct horse battery", confirmPassword: "correct horse battery", acceptTerms: "on" };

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

describe("the full name", () => {
  it("takes one name or several, in any alphabet, with hyphens, apostrophes and full stops", () => {
    for (const name of ["Ngozi", "Ada Lovelace", "Jean-Luc Picard", "Shaun O'Brien", "Zoë Müller", "李雷", "J. R. R. Tolkien", "محمد علي"]) expect(fullName.safeParse(name).success, name).toBe(true);
  });

  it("needs at least 2 letters, and says so (not that the characters are wrong)", () => {
    for (const name of ["A", "李", "--", "x"]) {
      const result = fullName.safeParse(name);
      expect(!result.success && result.error.issues.at(-1)?.message, name).toBe("Use at least 2 letters.");
    }
    for (const name of ["Al", "Bo", "李雷", "A B"]) expect(fullName.safeParse(name).success, name).toBe(true);
  });

  it("is tidied of spaces at the ends, and is required", () => {
    expect(fullName.parse("  Ada Lovelace  ")).toBe("Ada Lovelace");
    expect(fullName.safeParse("   ").success).toBe(false);
    expect(registerSchema.safeParse({ name: "", email: "a@example.com", password: "abcdefgh", confirmPassword: "abcdefgh", acceptTerms: "on" }).success).toBe(false);
  });

  it("refuses digits, symbols, addresses and long names, with a message beside the field", () => {
    for (const name of ["Ada2", "Ada_L", "ada@example.com", "<b>Ada</b>", "Ada!", "x".repeat(NAME_MAX_LENGTH + 1)]) expect(fullName.safeParse(name).success, name).toBe(false);
    const result = profileSchema.safeParse({ name: "Ada2" });
    expect(!result.success && result.error.issues[0]?.message).toBe("Use letters, spaces, hyphens and apostrophes only.");
  });
});

describe("changePasswordSchema", () => {
  const change = { currentPassword: "the old one", newPassword: "a brand new one", confirmNewPassword: "a brand new one" };

  it("needs the current password, a new one of enough length, and the same one twice", () => {
    expect(changePasswordSchema.safeParse(change).success).toBe(true);
    expect(changePasswordSchema.safeParse({ ...change, currentPassword: "" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ ...change, newPassword: "short", confirmNewPassword: "short" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ ...change, confirmNewPassword: "different" }).success).toBe(false);
  });

  it("refuses a new password that is the old one, beside the new field", () => {
    const result = changePasswordSchema.safeParse({ currentPassword: "same password", newPassword: "same password", confirmNewPassword: "same password" });
    expect(!result.success && result.error.issues[0]?.path[0]).toBe("newPassword");
  });
});

describe("deleteAccountSchema", () => {
  it("needs the password and the ticked box", () => {
    expect(deleteAccountSchema.safeParse({ password: "pw", confirm: "on" }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({ password: "pw", confirm: null }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ password: "", confirm: "on" }).success).toBe(false);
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
