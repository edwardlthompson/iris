import type { UsageProduct } from "@iris/adapter-cursor";
import { describe, expect, it } from "vitest";
import { antigravityGroups, officialAntigravityProducts } from "./antigravity-meters.js";
import type { AgQuota } from "./antigravity-quota.js";

type OfficialInput = Parameters<typeof officialAntigravityProducts>[0];

const NOW = Date.UTC(2026, 10, 29, 16, 0);
const NONE = { turns: 0, tokens: 0, costUsd: 0 };
const quota: AgQuota = {
  at: NOW - 60_000,
  credits: 0,
  groups: [
    {
      id: "agy-gemini",
      label: "Gemini",
      h5Left: 98.99,
      d7Left: 65.64,
      reset5h: "4h 41m",
      reset7d: "3d 9h",
    },
    {
      id: "agy-claude",
      label: "Claude/GPT",
      h5Left: null,
      d7Left: 29.9,
      reset5h: null,
      reset7d: "5d 13h",
    },
  ],
};

function dial(id: string, left: number): UsageProduct {
  return {
    id,
    program: "antigravity",
    label: "Antigravity",
    name: `Antigravity · ${id}`,
    models: "From the open app",
    h5Left: left,
    d7Left: left,
    reset5h: null,
    reset7d: null,
    h5Disabled: false,
  };
}

function official(
  over: Partial<AgQuota> = {},
  rest: Partial<Pick<OfficialInput, "iris5h" | "parked">> = {},
) {
  return officialAntigravityProducts({
    quota: { ...quota, ...over },
    iris5h: rest.iris5h ?? NONE,
    iris7d: NONE,
    parked: rest.parked ?? null,
  });
}

describe("antigravityGroups", () => {
  it("routes on the official figures when they were read, not on the open app's dials", () => {
    // The lower of the 5-hour and weekly figures decides: the weekly 65.64 is what runs out first.
    expect(antigravityGroups([dial("ag-gemini4neon", 10)], quota)).toEqual({
      "ag-gemini": 65.64,
      "ag-claudegpt": 29.9,
    });
  });

  it("counts an empty weekly window against the family, even with room in the 5-hour window", () => {
    const exhausted: AgQuota = {
      ...quota,
      groups: [
        {
          id: "agy-claude",
          label: "Claude/GPT",
          h5Left: 40.2,
          d7Left: 0,
          reset5h: "1h",
          reset7d: "5d 7h",
        },
      ],
    };
    expect(antigravityGroups([], exhausted)).toEqual({ "ag-claudegpt": 0 });
  });

  it("routes on the open app's dials when there is no official reading", () => {
    expect(antigravityGroups([dial("ag-gemini4neon", 99), dial("ag-claude", 40)], null)).toEqual({
      "ag-gemini4neon": 99,
      "ag-claude": 40,
    });
  });

  it("leaves out products that are not Antigravity's", () => {
    expect(antigravityGroups([dial("cursor", 50)], null)).toEqual({});
  });
});

describe("officialAntigravityProducts", () => {
  it("makes one meter per model family, with its own reset times and no stale flag", () => {
    const [gemini, claude] = official();
    expect(gemini).toMatchObject({
      id: "agy-gemini",
      program: "antigravity-cli",
      label: "Antigravity",
      name: "Antigravity · Gemini",
      h5Left: 98.99,
      d7Left: 65.64,
      reset5h: "4h 41m",
      reset7d: "3d 9h",
      h5Disabled: false,
      stale: false,
      asOf: NOW - 60_000,
    });
    expect(claude).toMatchObject({
      id: "agy-claude",
      name: "Antigravity · Claude/GPT",
      h5Left: null,
      d7Left: 29.9,
      h5Disabled: true,
    });
  });

  it("says when the CLI was asked, what credits remain, and what Iris ran on any model", () => {
    const [gemini] = official({}, { iris5h: { turns: 2, tokens: 1500, costUsd: 0.1 } });
    expect(gemini?.models).toMatch(
      /^Official reading from Antigravity's \/usage at .*\. Credits left: 0\. Iris ran 2 turns, 1\.5k tokens in the last 5 h and no turns in the last 7 d, on any Antigravity model\./,
    );
  });

  it("leaves out the credits line when the CLI gave no credits figure", () => {
    const [gemini] = official({ credits: null });
    expect(gemini?.models).not.toMatch(/Credits left/);
  });

  it("says when Iris is parked on Antigravity", () => {
    const [gemini] = official({}, { parked: { kind: "rate", until: NOW + 60 * 60_000 } });
    expect(gemini?.models).toMatch(/Parked after a rate limit; tries again at /);
  });
});

describe("officialAntigravityProducts CLI version", () => {
  it("carries the Antigravity CLI version on each product for the dial's indicators", () => {
    const products = officialAntigravityProducts({
      quota,
      iris5h: NONE,
      iris7d: NONE,
      parked: null,
      cliVersion: "1.5.28",
    } as OfficialInput);
    expect(products.map((p) => p.cliVersion)).toEqual(["1.5.28", "1.5.28"]);
  });

  it("leaves the version empty when the CLI did not report one", () => {
    const products = officialAntigravityProducts({
      quota,
      iris5h: NONE,
      iris7d: NONE,
      parked: null,
    } as OfficialInput);
    expect(products.map((p) => p.cliVersion)).toEqual([null, null]);
  });
});

describe("officialAntigravityProducts context window", () => {
  it("carries the context-window share on each product for the dial", () => {
    const products = officialAntigravityProducts({
      quota,
      iris5h: NONE,
      iris7d: NONE,
      parked: null,
      cliVersion: "1.5.28",
      contextPct: 21,
    } as OfficialInput);
    expect(products.map((p) => p.contextPct)).toEqual([21, 21]);
  });

  it("leaves the context share empty when no turn has reported one", () => {
    const products = officialAntigravityProducts({
      quota,
      iris5h: NONE,
      iris7d: NONE,
      parked: null,
    } as OfficialInput);
    expect(products.map((p) => p.contextPct)).toEqual([null, null]);
  });
});
