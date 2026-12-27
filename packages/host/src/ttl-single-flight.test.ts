import { describe, expect, it } from "vitest";
import { keyedTtlSingleFlight, ttlSingleFlight } from "./ttl-single-flight.js";

describe("ttlSingleFlight", () => {
  it("runs once for callers that arrive together, and they share the result", async () => {
    let runs = 0;
    const get = ttlSingleFlight(
      async () => {
        runs += 1;
        await Promise.resolve();
        return runs;
      },
      1000,
      () => 0,
    );
    const [a, b] = await Promise.all([get(), get()]);
    expect(runs).toBe(1);
    expect([a, b]).toEqual([1, 1]);
  });

  it("reuses the result until its time to live runs out", async () => {
    let now = 0;
    let runs = 0;
    const get = ttlSingleFlight(
      async () => {
        runs += 1;
        return runs;
      },
      1000,
      () => now,
    );
    expect(await get()).toBe(1);
    now = 999;
    expect(await get()).toBe(1);
    now = 1000;
    expect(await get()).toBe(2);
    expect(runs).toBe(2);
  });

  it("does not keep a failure, so the next caller runs it again", async () => {
    let runs = 0;
    const get = ttlSingleFlight(
      async () => {
        runs += 1;
        if (runs === 1) throw new Error("probe failed");
        return "ok";
      },
      1000,
      () => 0,
    );
    await expect(get()).rejects.toThrow("probe failed");
    expect(await get()).toBe("ok");
    expect(runs).toBe(2);
  });

  it("gives a failure to every caller that was waiting on that run", async () => {
    const get = ttlSingleFlight(
      async () => {
        await Promise.resolve();
        throw new Error("down");
      },
      1000,
      () => 0,
    );
    const settled = await Promise.allSettled([get(), get()]);
    expect(settled.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  });
});

describe("peek", () => {
  it("returns nothing before the first run, then the last result even when it is stale", async () => {
    let now = 0;
    let runs = 0;
    const get = ttlSingleFlight(
      async () => {
        runs += 1;
        return runs;
      },
      1000,
      () => now,
    );
    expect(get.peek()).toBeUndefined();
    expect(runs).toBe(0);
    expect(await get()).toBe(1);
    now = 5000;
    expect(get.peek()).toBe(1);
    expect(runs).toBe(1);
  });
});

describe("keyedTtlSingleFlight", () => {
  it("keeps one result per key, so another key still runs", async () => {
    const seen: string[] = [];
    const get = keyedTtlSingleFlight(
      async (key: string) => {
        seen.push(key);
        return `changes for ${key}`;
      },
      1000,
      () => 0,
    );
    expect(await get("repo-a")).toBe("changes for repo-a");
    expect(await get("repo-b")).toBe("changes for repo-b");
    expect(await get("repo-a")).toBe("changes for repo-a");
    expect(seen).toEqual(["repo-a", "repo-b"]);
  });
});

describe("ttlSingleFlight invalidate", () => {
  it("runs again at once after it is invalidated, even inside the time to live", async () => {
    let runs = 0;
    const get = ttlSingleFlight(
      async () => {
        runs += 1;
        return runs;
      },
      60_000,
      () => 0,
    );
    expect(await get()).toBe(1);
    get.invalidate();
    expect(await get()).toBe(2);
  });
});
