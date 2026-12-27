import { afterEach, describe, expect, it } from "vitest";
import { clearHfScoreCache, computeHfScore, fetchHfScores } from "./hf-scores.js";

afterEach(() => clearHfScoreCache());

describe("Hugging Face score helper", () => {
  it("computes a bounded 0-100 log score from downloads and likes and returns null when empty", () => {
    expect(computeHfScore({})).toBeNull();
    const low = computeHfScore({ downloads: 100, likes: 10 })!;
    const high = computeHfScore({ downloads: 2_000_000, likes: 5_000 })!;
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(low);
    expect(high).toBeLessThanOrEqual(100);
  });

  it("caches scores and degrades gracefully on HTTP failure", async () => {
    let calls = 0;
    const fetchFn = (async (input: string | URL | Request) => {
      calls += 1;
      if (String(input).includes("good/model")) {
        return new Response(JSON.stringify({ downloads: 100_000, likes: 500 }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const first = await fetchHfScores(["good/model", "bad/model"], { fetchFn, now: () => 1000 });
    expect(first.get("good/model")).toBeGreaterThan(50);
    expect(first.has("bad/model")).toBe(false);
    expect(calls).toBe(2);

    const second = await fetchHfScores(["good/model", "bad/model"], { fetchFn, now: () => 2000 });
    expect(second.get("good/model")).toBe(first.get("good/model"));
    expect(calls).toBe(2);
  });
});
