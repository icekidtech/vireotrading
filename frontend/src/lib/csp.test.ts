import { describe, expect, it } from "vitest";
import { buildCsp, generateNonce } from "./csp";

describe("buildCsp", () => {
  it("only allows scripts and styles that carry the nonce", () => {
    const csp = buildCsp("abc123", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).toContain("style-src 'self' 'nonce-abc123'");
    // Scripts and style elements are never opened up by default; only style attributes are (see below).
    const directive = (name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";
    expect(directive("script-src")).not.toContain("unsafe-inline");
    expect(directive("style-src")).not.toContain("unsafe-inline");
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

  it("never allows inline scripts or eval in production, whatever else is relaxed", () => {
    for (const csp of [buildCsp("n", false), buildCsp("n", false, { allowStyleElements: true })]) {
      const scripts = csp.split("; ").find((d) => d.startsWith("script-src "))!;
      expect(scripts).toBe("script-src 'self' 'nonce-n' 'strict-dynamic'");
    }
  });

  it("allows inline style attributes everywhere (Next adds them), but style elements only where asked", () => {
    expect(buildCsp("n", false)).toContain("style-src-attr 'unsafe-inline'");
    expect(buildCsp("n", false)).not.toContain("style-src-elem");
    expect(buildCsp("n", false, { allowStyleElements: true })).toContain("style-src-elem 'self' 'unsafe-inline'");
  });

  it("makes a different nonce every time", () => {
    expect(generateNonce()).not.toBe(generateNonce());
  });
});
