import { describe, expect, it } from "vitest";
import { buildCsp, generateNonce } from "./csp";

describe("buildCsp", () => {
  it("only allows scripts and styles that carry the nonce", () => {
    const csp = buildCsp("abc123", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).toContain("style-src 'self' 'nonce-abc123'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("blocks plugins, framing and base-tag hijacking, and keeps forms on this site", () => {
    const csp = buildCsp("n", false);
    for (const rule of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"]) {
      expect(csp).toContain(rule);
    }
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("allows eval and the hot-reload socket only in development", () => {
    const dev = buildCsp("n", true);
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain("ws://localhost:*");
    const prod = buildCsp("n", false);
    expect(prod).not.toContain("ws://");
  });

  it("keeps styles locked to the nonce in production, and loosens only in development", () => {
    expect(buildCsp("n", false)).toContain("style-src 'self' 'nonce-n'");
    expect(buildCsp("n", true)).toContain("style-src 'self' 'unsafe-inline'");
  });

  it("makes a different nonce every time", () => {
    expect(generateNonce()).not.toBe(generateNonce());
  });
});
