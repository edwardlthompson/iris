import { describe, expect, it } from "vitest";
import { antigravityGroups, officialAntigravityProducts } from "./antigravity-meters.js";
import { createAntigravityQuota, type AgQuota, type RunAgy } from "./antigravity-quota.js";

// What `agy usage --json` printed on 30 December 2026 (CLI 1.6.6; fields trimmed). Its "Claude and GPT models" buckets
// read a fixed 100% with no reset time: the command has no figure for them, so Iris must not show one as a reading.
const NOW = Date.parse("2026-12-30T01:12:00Z");
const NONE = { turns: 0, tokens: 0, costUsd: 0 };
const NO_CREDITS = JSON.stringify({ num_turns: 0, command: { data: { remaining_credits: 0 } } });

const OBSERVED_CLAUDE_BUCKETS = [
  { id: "3p-weekly", window: "weekly", remaining_fraction: 1 },
  { id: "3p-5h", window: "5h", remaining_fraction: 1 },
];

function usageJson(claudeBuckets: object[]): string {
  return JSON.stringify({
    num_turns: 0,
    command: {
      data: {
        groups: [
          {
            name: "Gemini Models",
            buckets: [
              {
                id: "gemini-weekly",
                window: "weekly",
                remaining_fraction: 0.6380228,
                reset_time: "2027-01-03T04:46:39Z",
              },
              {
                id: "gemini-5h",
                window: "5h",
                remaining_fraction: 0.6516259,
                reset_time: "2026-12-31T01:39:54Z",
              },
            ],
          },
          { name: "Claude and GPT models", buckets: claudeBuckets },
        ],
      },
    },
  });
}

function runnerFor(usage: string): RunAgy {
  return async (_agy, args) => ({ code: 0, stdout: args[0] === "usage" ? usage : NO_CREDITS });
}

async function readWith(usage: string) {
  return createAntigravityQuota({ run: runnerFor(usage), now: () => NOW })("agy");
}

describe("the Antigravity reading for a family with no figure", () => {
  it("reads a Claude/GPT bucket that has no reset time as no figure, not as 100%", async () => {
    const result = await readWith(usageJson(OBSERVED_CLAUDE_BUCKETS));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const claude = result.quota.groups.find((g) => g.id === "agy-claude");
    expect(claude).toMatchObject({ h5Left: null, d7Left: null, reset5h: null, reset7d: null });
    const gemini = result.quota.groups.find((g) => g.id === "agy-gemini");
    expect(gemini?.d7Left).toBeCloseTo(63.8, 1);
    expect(gemini?.h5Left).toBeCloseTo(65.16, 1);
  });

  it("still reads a full bucket that has a reset time as 100%", async () => {
    const full = [
      {
        id: "3p-weekly",
        window: "weekly",
        remaining_fraction: 1,
        reset_time: "2027-01-05T00:00:00Z",
      },
      { id: "3p-5h", window: "5h", remaining_fraction: 1, reset_time: "2026-12-30T05:00:00Z" },
    ];
    const result = await readWith(usageJson(full));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const claude = result.quota.groups.find((g) => g.id === "agy-claude");
    expect(claude).toMatchObject({
      h5Left: 100,
      d7Left: 100,
      reset5h: "3h 48m",
      reset7d: "5d 22h",
    });
  });
});

describe("the phone meter for a family with no figure", () => {
  const quota: AgQuota = {
    at: NOW,
    credits: null,
    groups: [
      {
        id: "agy-gemini",
        label: "Gemini",
        h5Left: 65.16,
        d7Left: 63.8,
        reset5h: "23h 0m",
        reset7d: "3d 3h",
      },
      {
        id: "agy-claude",
        label: "Claude/GPT",
        h5Left: null,
        d7Left: null,
        reset5h: null,
        reset7d: null,
      },
    ],
  };

  it("shows no meter for that family, and says why, rather than a full dial", () => {
    const products = officialAntigravityProducts({
      quota,
      iris5h: NONE,
      iris7d: NONE,
      parked: null,
    });
    const claude = products.find((p) => p.id === "agy-claude");
    expect(claude).toMatchObject({ h5Left: null, d7Left: null, h5Disabled: true });
    expect(claude?.models).toContain("gives no figure for this family, so there is no meter.");
    const gemini = products.find((p) => p.id === "agy-gemini");
    expect(gemini?.models).toContain("Official reading from Antigravity's /usage at");
    expect(gemini).toMatchObject({ d7Left: 63.8, h5Left: 65.16 });
  });

  it("keeps routing treating that family as available, as it did before the reading changed", () => {
    expect(antigravityGroups([], quota)).toEqual({ "ag-gemini": 63.8, "ag-claudegpt": 100 });
  });
});
