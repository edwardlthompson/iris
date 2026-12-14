import { describe, expect, it } from "vitest";
import {
  agyAcpVersionWarning,
  agyVersionWarning,
  parseAgyUsage,
  readAntigravityQuotaCli,
} from "./antigravity.js";

const now = Date.UTC(2026, 10, 29, 16, 0);

const sampleUsage = JSON.stringify({
  num_turns: 0,
  command: {
    data: {
      groups: [
        {
          name: "Gemini",
          buckets: [
            {
              window: "5h",
              remaining_fraction: 0.8,
              reset_time: new Date(now + 3_600_000).toISOString(),
            },
            {
              window: "7d",
              remaining_fraction: 0.55,
              reset_time: new Date(now + 2 * 24 * 3_600_000).toISOString(),
            },
          ],
        },
      ],
    },
  },
});

describe("parseAgyUsage", () => {
  it("maps remaining fractions to percents", () => {
    const r = parseAgyUsage(sampleUsage, now);
    expect(r).toMatchObject({ ok: true, h5Left: 80, d7Left: 55, method: "agy" });
  });

  it("rejects a model turn", () => {
    const r = parseAgyUsage(JSON.stringify({ num_turns: 1, command: { data: {} } }), now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/model turn/);
  });
});

describe("readAntigravityQuotaCli", () => {
  it("merges credits from /credits", async () => {
    const r = await readAntigravityQuotaCli("agy", async (_agy, args) => {
      if (args[1] === "/usage") return { code: 0, stdout: sampleUsage };
      return {
        code: 0,
        stdout: JSON.stringify({
          num_turns: 0,
          command: { data: { remaining_credits: 12 } },
        }),
      };
    });
    expect(r).toMatchObject({ ok: true, credits: 12, d7Left: 55 });
  });

  it("reads the quota from agy usage --json, not from print mode", async () => {
    const calls: string[][] = [];
    const r = await readAntigravityQuotaCli("agy", async (_agy, args) => {
      calls.push(args);
      if (args[0] === "usage") return { code: 0, stdout: sampleUsage };
      return {
        code: 0,
        stdout: JSON.stringify({ num_turns: 0, command: { data: { remaining_credits: 7 } } }),
      };
    });
    expect(r).toMatchObject({ ok: true, h5Left: 80, d7Left: 55, credits: 7 });
    expect(calls[0]).toEqual(["usage", "--json"]);
    expect(calls.some((a) => a.includes("/usage"))).toBe(false);
  });

  it("falls back to print-mode /usage when agy usage --json fails", async () => {
    const calls: string[][] = [];
    const r = await readAntigravityQuotaCli("agy", async (_agy, args) => {
      calls.push(args);
      if (args[0] === "usage") return { code: 2, stdout: "error: unknown command usage" };
      if (args[1] === "/usage") return { code: 0, stdout: sampleUsage };
      return {
        code: 0,
        stdout: JSON.stringify({ num_turns: 0, command: { data: { remaining_credits: 3 } } }),
      };
    });
    expect(r).toMatchObject({ ok: true, h5Left: 80, credits: 3 });
    expect(calls).toContainEqual(["-p", "/usage", "--output-format", "json"]);
  });
});

describe("agyAcpVersionWarning", () => {
  it("is silent for 1.5.28 and later", () => {
    expect(agyAcpVersionWarning("1.5.28")).toBeNull();
    expect(agyAcpVersionWarning("1.5.29\n")).toBeNull();
  });

  it("warns below 1.5.28 and names the version, even when the print-mode check is satisfied", () => {
    expect(agyVersionWarning("1.5.27")).toBeNull();
    expect(agyAcpVersionWarning("1.5.27")).toMatch(/1\.5\.27[\s\S]*1\.5\.28/);
  });

  it("is silent when the output holds no version", () => {
    expect(agyAcpVersionWarning("not a version")).toBeNull();
  });
});

describe("agyVersionWarning", () => {
  it("is silent for 1.5.24 and later", () => {
    expect(agyVersionWarning("1.5.24\n")).toBeNull();
    expect(agyVersionWarning("1.5.25")).toBeNull();
    expect(agyVersionWarning("2.0.0")).toBeNull();
  });

  it("warns for an older CLI and names its version", () => {
    expect(agyVersionWarning("1.5.23")).toMatch(/1\.5\.23[\s\S]*1\.5\.24/);
    expect(agyVersionWarning("1.4.9")).toMatch(/1\.4\.9/);
  });

  it("says nothing when the output holds no version", () => {
    expect(agyVersionWarning("")).toBeNull();
    expect(agyVersionWarning("command not found")).toBeNull();
  });
});
