import { describe, expect, it } from "vitest";
import { ALL_TOOLS, toolLabel, whatsappLink } from "./support";

describe("support", () => {
  it("turns a number into a WhatsApp link, and anything else into nothing", () => {
    expect(whatsappLink("+234 801 234 5678")).toBe("https://wa.me/2348012345678");
    expect(whatsappLink("0801 234 5678")).toBeNull();
    expect(whatsappLink("call us")).toBeNull();
    expect(whatsappLink("")).toBeNull();
    expect(whatsappLink(undefined)).toBeNull();
  });

  it("names every tool in words, with ids the server accepts", () => {
    expect(toolLabel("fib-retracement")).toBe("Fibonacci retracement");
    expect(toolLabel("indicator:rsi")).toBe("RSI");
    expect(toolLabel("ai-ask")).toBe("Ask the AI");
    for (const tool of ALL_TOOLS) expect(tool).toMatch(/^[a-z0-9:-]{2,40}$/);
  });
});
