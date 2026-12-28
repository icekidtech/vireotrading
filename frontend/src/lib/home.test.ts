import { describe, expect, it } from "vitest";
import { landingUrl } from "./home";

describe("the landing page's address", () => {
  it("accepts web addresses only", () => {
    expect(landingUrl("https://vireo.example")).toBe("https://vireo.example/");
    expect(landingUrl("javascript:alert(1)")).toBeNull();
    expect(landingUrl("vireo.example")).toBeNull();
    expect(landingUrl(undefined)).toBeNull();
  });
});
