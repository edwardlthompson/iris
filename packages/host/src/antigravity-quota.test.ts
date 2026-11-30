import { describe, expect, it } from "vitest";
import { createAntigravityQuota, type RunAgy } from "./antigravity-quota.js";

// What `agy -p "/usage" --output-format json` printed on 29 November 2026 (fields trimmed).
const USAGE_JSON = JSON.stringify({
  conversation_id: "",
  status: "SUCCESS",
  response: "Gemini Models\tWeekly Limit Remaining\t66%\t2026-12-03T07:10:38Z\n",
  duration_seconds: 0,
  num_turns: 0,
  usage: {
    input_tokens: 0,
    output_tokens: 0,
    thinking_tokens: 0,
    cache_read_tokens: 0,
    total_tokens: 0,
  },
  command: {
    name: "usage",
    data: {
      groups: [
        {
          name: "Gemini Models",
          buckets: [
            {
              id: "gemini-weekly",
              window: "weekly",
              remaining_fraction: 0.6563610434532166,
              reset_time: "2026-12-03T07:10:38Z",
            },
            {
              id: "gemini-5h",
              window: "5h",
              remaining_fraction: 0.9899333119392395,
              reset_time: "2026-11-30T02:45:06Z",
            },
          ],
        },
        {
          name: "Claude and GPT models",
          buckets: [
            {
              id: "3p-weekly",
              window: "weekly",
              remaining_fraction: 0.2989831566810608,
              reset_time: "2026-12-05T11:22:56Z",
            },
            {
              id: "3p-5h",
              window: "5h",
              remaining_fraction: 0.5979663133621216,
              reset_time: "2026-11-29T22:42:37Z",
            },
          ],
        },
      ],
    },
  },
});

const CREDITS_JSON = JSON.stringify({
  conversation_id: "",
  status: "SUCCESS",
  response: "Remaining credits\t0\n",
  duration_seconds: 0,
  num_turns: 0,
  usage: {
    input_tokens: 0,
    output_tokens: 0,
    thinking_tokens: 0,
    cache_read_tokens: 0,
    total_tokens: 0,
  },
  command: {
    name: "credits",
    data: { remaining_credits: 0, upgrade_uri: "https://antigravity.google/g1-upgrade" },
  },
});

const NOW = Date.parse("2026-11-29T22:04:06Z");
const TEN_MINUTES = 10 * 60_000;

function recorder(usage: string, credits: string, usageCode = 0) {
  const calls: Array<{ agy: string; args: string[] }> = [];
  const run: RunAgy = async (agy, args) => {
    calls.push({ agy, args });
    if (args[1] === "/usage") return { code: usageCode, stdout: usage };
    return { code: 0, stdout: credits };
  };
  return { run, calls, usageCalls: () => calls.filter((c) => c.args[1] === "/usage").length };
}

describe("the official Antigravity usage reading", () => {
  it("turns the 5-hour and weekly buckets into a Gemini group and a Claude/GPT group", async () => {
    const { run } = recorder(USAGE_JSON, CREDITS_JSON);
    const result = await createAntigravityQuota({ run, now: () => NOW })("agy");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const gemini = result.quota.groups.find((g) => g.id === "agy-gemini");
    expect(gemini).toMatchObject({ label: "Gemini", reset5h: "4h 41m", reset7d: "3d 9h" });
    expect(gemini?.h5Left).toBeCloseTo(98.99, 1);
    expect(gemini?.d7Left).toBeCloseTo(65.64, 1);
    const claude = result.quota.groups.find((g) => g.id === "agy-claude");
    expect(claude).toMatchObject({ label: "Claude/GPT", reset5h: "38m", reset7d: "5d 13h" });
    expect(claude?.h5Left).toBeCloseTo(59.8, 1);
    expect(claude?.d7Left).toBeCloseTo(29.9, 1);
    expect(result.quota.credits).toBe(0);
  });

  it("reads the command at most once in ten minutes", async () => {
    let clock = NOW;
    const { run, usageCalls } = recorder(USAGE_JSON, CREDITS_JSON);
    const read = createAntigravityQuota({ run, now: () => clock, ttlMs: TEN_MINUTES });
    await read("agy");
    await read("agy");
    expect(usageCalls()).toBe(1);
    clock += TEN_MINUTES;
    await read("agy");
    expect(usageCalls()).toBe(2);
  });

  it("keeps a failed run for the same ten minutes instead of calling again", async () => {
    const { run, usageCalls } = recorder("not json", CREDITS_JSON, 1);
    const read = createAntigravityQuota({ run, now: () => NOW });
    const first = await read("agy");
    expect(first.ok).toBe(false);
    await read("agy");
    expect(usageCalls()).toBe(1);
  });

  it("stops calling the command for good if it ever starts a model turn", async () => {
    let clock = NOW;
    const turned = JSON.stringify({ ...JSON.parse(USAGE_JSON), num_turns: 1 });
    const { run, usageCalls } = recorder(turned, CREDITS_JSON);
    const read = createAntigravityQuota({ run, now: () => clock, ttlMs: TEN_MINUTES });
    const first = await read("agy");
    expect(first.ok).toBe(false);
    clock += 24 * 60 * 60_000;
    const later = await read("agy");
    expect(later.ok).toBe(false);
    expect(usageCalls()).toBe(1);
  });

  it("rejects output that has no Gemini or Claude group", async () => {
    const empty = JSON.stringify({
      ...JSON.parse(USAGE_JSON),
      command: { name: "usage", data: { groups: [] } },
    });
    const { run } = recorder(empty, CREDITS_JSON);
    const result = await createAntigravityQuota({ run, now: () => NOW })("agy");
    expect(result.ok).toBe(false);
  });

  it("reads the command once for one install, however its path is spelled", async () => {
    const { run, usageCalls } = recorder(USAGE_JSON, CREDITS_JSON);
    const read = createAntigravityQuota({ run, now: () => NOW });
    await read("agy");
    await read("./agy");
    expect(usageCalls()).toBe(1);
  });
});
