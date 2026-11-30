import { describe, expect, it } from "vitest";
import { parseAgyUsage, readAntigravityQuotaCli } from "./antigravity.js";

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
});
