import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchVeniceLiveInventory } from "./venice-featured.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("fetchVeniceLiveInventory key check", () => {
  it("flags a key that Venice refuses with 401", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
    const refused = async () => new Response("Unauthorized", { status: 401 });
    const live = await fetchVeniceLiveInventory("vn_bad", refused as unknown as typeof fetch);
    expect(live?.keyRejected).toBe(true);
  });

  it("does not flag a key that works, once the short cache has expired", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T12:05:00Z"));
    const works = async (url: string | URL | Request) =>
      String(url).includes("rate_limits")
        ? new Response(
            JSON.stringify({ data: { accessPermitted: true, balances: { USD: 5, DIEM: 1 } } }),
            { status: 200 },
          )
        : new Response(JSON.stringify({ data: [{ id: "m1" }] }), { status: 200 });
    const live = await fetchVeniceLiveInventory("vn_good", works as unknown as typeof fetch);
    expect(live?.keyRejected).toBe(false);
    expect(live?.usdBalance).toBe(5);
  });
});
