import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshTokens, resetRefreshCache } from "./refresh";

vi.mock("./backend", () => ({ backendFetch: vi.fn() }));
import { backendFetch } from "./backend";

const mockedFetch = vi.mocked(backendFetch);
const pair = { accessToken: "new-a", refreshToken: "new-r", expiresIn: 900 };

describe("refreshTokens", () => {
  beforeEach(() => {
    resetRefreshCache();
    mockedFetch.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("shares one backend call between concurrent refreshes with the same token", async () => {
    mockedFetch.mockResolvedValue({ status: 200, data: pair });

    const results = await Promise.all([refreshTokens("old"), refreshTokens("old"), refreshTokens("old")]);

    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(results).toEqual([pair, pair, pair]);
  });

  it("answers a request that arrives just after from the remembered result", async () => {
    mockedFetch.mockResolvedValue({ status: 200, data: pair });
    await refreshTokens("old");
    expect(await refreshTokens("old")).toEqual(pair);
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });

  it("refreshes again once the remembered result has aged out", async () => {
    vi.useFakeTimers();
    mockedFetch.mockResolvedValue({ status: 200, data: pair });
    await refreshTokens("old");
    vi.advanceTimersByTime(21_000);
    await refreshTokens("old");
    expect(mockedFetch).toHaveBeenCalledTimes(2);
  });

  it("does not mix up different tokens", async () => {
    mockedFetch.mockResolvedValue({ status: 200, data: pair });
    await Promise.all([refreshTokens("one"), refreshTokens("two")]);
    expect(mockedFetch).toHaveBeenCalledTimes(2);
  });

  it("returns null when the backend refuses, or answers something unexpected", async () => {
    mockedFetch.mockResolvedValueOnce({ status: 401, data: null });
    expect(await refreshTokens("bad")).toBeNull();
    mockedFetch.mockResolvedValueOnce({ status: 200, data: { nope: true } });
    expect(await refreshTokens("odd")).toBeNull();
    mockedFetch.mockResolvedValueOnce({ status: 503, data: null });
    expect(await refreshTokens("down")).toBeNull();
  });

  it("forwards the client IP so the backend rate-limits the user, not this server", async () => {
    mockedFetch.mockResolvedValue({ status: 200, data: pair });
    await refreshTokens("old", "203.0.113.7");
    expect(mockedFetch).toHaveBeenCalledWith("/auth/refresh", expect.objectContaining({ clientIp: "203.0.113.7" }));
  });
});
