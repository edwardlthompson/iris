import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_CLAUDE_CODE_VERSION, parseCliVersion } from "./oauth-usage.js";

// The live path also asks the installed Claude Code for its version and plan bars. These tests stub the usage endpoint,
// so the CLI is stubbed as well. Otherwise each refresh runs the Claude app's own claude.exe, which can take up to 12 s,
// and the result depends on what is installed on the machine. The CLI's own parsing is tested in cli-usage.test.ts.
vi.mock("./cli-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cli-runtime.js")>()),
  claudeCliVersion: async () => "2.1.337 (Claude Code)",
}));
vi.mock("./cli-usage.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cli-usage.js")>()),
  claudeCliUsage: async () => null,
}));

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const FIVE_H = "2026-12-01T15:30:00.000Z";
const SEVEN_D = "2026-12-03T09:00:00.000Z";
const LIVE_BODY = {
  five_hour: { utilization: 4, resets_at: FIVE_H },
  seven_day: { utilization: 60, resets_at: SEVEN_D },
};

type FetchImpl = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

let home = "";
let credsFile = "";
let cacheFile = "";
const savedEnv: Record<string, string | undefined> = {};

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(impl: FetchImpl) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

function writeCache(data: Record<string, unknown>): void {
  mkdirSync(join(home, ".iris"), { recursive: true });
  writeFileSync(cacheFile, JSON.stringify(data), "utf8");
}

async function usageModule() {
  return import("./oauth-usage.js");
}

beforeEach(() => {
  for (const key of ["USERPROFILE", "HOME", "IRIS_HOME"]) savedEnv[key] = process.env[key];
  home = mkdtempSync(join(tmpdir(), "iris-usage-"));
  process.env.USERPROFILE = home;
  process.env.HOME = home;
  process.env.IRIS_HOME = join(home, ".iris");
  mkdirSync(join(home, ".claude"), { recursive: true });
  credsFile = join(home, ".claude", ".credentials.json");
  cacheFile = join(home, ".iris", "claude-usage-cache.json");
  writeFileSync(
    credsFile,
    JSON.stringify({ claudeAiOauth: { accessToken: "tok-test", refreshToken: "ref-test" } }),
    "utf8",
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  rmSync(home, { recursive: true, force: true });
});

describe("Claude usage: stored times, not stored text", () => {
  it("keeps the reset times as absolute times, so the countdown moves", async () => {
    const { parseClaudeUsageBody, resetIn } = await usageModule();
    const snap = parseClaudeUsageBody(LIVE_BODY, NOW);
    expect(snap).toEqual({
      sessionLeft: 96,
      weekLeft: 40,
      reset5h: FIVE_H,
      reset7d: SEVEN_D,
      fetchedAt: NOW,
    });
    expect(resetIn(snap?.reset5h, NOW)).toBe("3h 30m");
    expect(resetIn(snap?.reset5h, NOW + 3_600_000)).toBe("2h 30m");
  });

  it("returns a live reading as not stale, and keeps it on disk with its time", async () => {
    const fetchFn = stubFetch(async () => okResponse(LIVE_BODY));
    const { claudeOauthUsage } = await usageModule();
    const reading = await claudeOauthUsage();
    expect(reading).toEqual({
      sessionLeft: 96,
      weekLeft: 40,
      reset5h: FIVE_H,
      reset7d: SEVEN_D,
      fetchedAt: NOW,
      stale: false,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(readFileSync(cacheFile, "utf8"))).toEqual({
      sessionLeft: 96,
      weekLeft: 40,
      reset5h: FIVE_H,
      reset7d: SEVEN_D,
      fetchedAt: NOW,
    });
  });

  it("does not ask again within the minute it was read", async () => {
    const fetchFn = stubFetch(async () => okResponse(LIVE_BODY));
    const { claudeOauthUsage } = await usageModule();
    await claudeOauthUsage();
    vi.setSystemTime(NOW + 30_000);
    const again = await claudeOauthUsage();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(again).toMatchObject({ stale: false, fetchedAt: NOW });
  });

  it("force bypasses the minute throttle and hits the live endpoint again", async () => {
    const fetchFn = stubFetch(async () => okResponse(LIVE_BODY));
    const { claudeOauthUsage } = await usageModule();
    await claudeOauthUsage();
    vi.setSystemTime(NOW + 10_000);
    const forced = await claudeOauthUsage({ force: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(forced).toMatchObject({ stale: false, fetchedAt: NOW + 10_000 });
  });
});

describe("Claude usage: a window the body does not report stays unknown", () => {
  it("keeps a missing weekly window as null instead of borrowing the session figure", async () => {
    const { parseClaudeUsageBody } = await usageModule();
    const snap = parseClaudeUsageBody({ five_hour: { utilization: 4, resets_at: FIVE_H } }, NOW);
    expect(snap).toEqual({
      sessionLeft: 96,
      weekLeft: null,
      reset5h: FIVE_H,
      reset7d: null,
      fetchedAt: NOW,
    });
  });

  it("keeps a missing session window as null instead of borrowing the weekly figure", async () => {
    const { parseClaudeUsageBody } = await usageModule();
    const snap = parseClaudeUsageBody({ seven_day: { utilization: 60, resets_at: SEVEN_D } }, NOW);
    expect(snap).toEqual({
      sessionLeft: null,
      weekLeft: 40,
      reset5h: null,
      reset7d: SEVEN_D,
      fetchedAt: NOW,
    });
  });

  it("round-trips a null window through the disk cache", async () => {
    writeCache({
      sessionLeft: 96,
      weekLeft: null,
      reset5h: FIVE_H,
      reset7d: null,
      fetchedAt: NOW - 6 * 60_000,
    });
    stubFetch(async () => new Response("down", { status: 503 }));
    const { claudeOauthUsage } = await usageModule();
    expect(await claudeOauthUsage()).toMatchObject({
      stale: true,
      sessionLeft: 96,
      weekLeft: null,
    });
  });

  it("drops a cache file with neither window", async () => {
    writeCache({ sessionLeft: null, weekLeft: null, fetchedAt: NOW - 60_000 });
    stubFetch(async () => new Response("down", { status: 503 }));
    const { claudeOauthUsage } = await usageModule();
    expect(await claudeOauthUsage()).toBeNull();
  });
});

describe("Claude usage: a failed request keeps the last reading, marked stale", () => {
  it("marks the stored reading stale, with its age, when the live request fails", async () => {
    writeCache({
      sessionLeft: 96,
      weekLeft: 40,
      reset5h: FIVE_H,
      reset7d: SEVEN_D,
      fetchedAt: NOW - 2 * 3_600_000,
    });
    stubFetch(async () => new Response("expired", { status: 401 }));
    const { claudeOauthUsage } = await usageModule();
    expect(await claudeOauthUsage()).toMatchObject({
      stale: true,
      sessionLeft: 96,
      fetchedAt: NOW - 7_200_000,
    });
  });

  it("returns null when the live request fails and nothing is stored", async () => {
    stubFetch(async () => {
      throw new Error("offline");
    });
    const { claudeOauthUsage } = await usageModule();
    expect(await claudeOauthUsage()).toBeNull();
  });

  it("keeps the last reading in memory after the minute, marked stale", async () => {
    stubFetch(async () => okResponse(LIVE_BODY));
    const { claudeOauthUsage } = await usageModule();
    await claudeOauthUsage();
    vi.unstubAllGlobals();
    stubFetch(async () => new Response("down", { status: 503 }));
    vi.setSystemTime(NOW + 5 * 60_000);
    expect(await claudeOauthUsage()).toMatchObject({ stale: true, fetchedAt: NOW });
  });

  it("keeps a reading a minute old unmarked when one live request fails", async () => {
    stubFetch(async () => okResponse(LIVE_BODY));
    const { claudeOauthUsage } = await usageModule();
    await claudeOauthUsage();
    vi.unstubAllGlobals();
    stubFetch(async () => new Response("down", { status: 503 }));
    vi.setSystemTime(NOW + 60_000);
    expect(await claudeOauthUsage()).toMatchObject({ stale: false, fetchedAt: NOW });
  });

  it("keeps the last reading across a restart", async () => {
    stubFetch(async () => okResponse(LIVE_BODY));
    const first = await usageModule();
    await first.claudeOauthUsage();
    vi.unstubAllGlobals();
    vi.resetModules();
    stubFetch(async () => {
      throw new Error("offline");
    });
    const second = await usageModule();
    vi.setSystemTime(NOW + 6 * 60_000);
    expect(await second.claudeOauthUsage()).toMatchObject({
      stale: true,
      reset5h: FIVE_H,
      fetchedAt: NOW,
    });
  });

  it("reads an older cache that stored the reset as text, and drops that text", async () => {
    writeCache({
      at: NOW - 3_600_000,
      sessionLeft: 50,
      weekLeft: 20,
      reset5h: "3h 30m",
      reset7d: "2d 0h",
    });
    stubFetch(async () => {
      throw new Error("offline");
    });
    const { claudeOauthUsage } = await usageModule();
    expect(await claudeOauthUsage()).toMatchObject({
      stale: true,
      sessionLeft: 50,
      reset5h: null,
      reset7d: null,
      fetchedAt: NOW - 3_600_000,
    });
  });
});

describe("Claude usage: no token refresh, no credential writes", () => {
  it("asks only the usage endpoint, and leaves the credentials file as it was", async () => {
    const before = readFileSync(credsFile, "utf8");
    const fetchFn = stubFetch(async () => new Response("expired", { status: 401 }));
    const { claudeOauthUsage } = await usageModule();
    await claudeOauthUsage();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe(USAGE_URL);
    expect(readFileSync(credsFile, "utf8")).toBe(before);
    expect(existsSync(join(home, ".claude", "credentials.json"))).toBe(false);
  });
});

describe("the usage request's User-Agent (Sprint 31, row 54)", () => {
  it("reads the version from a claude --version line", () => {
    expect(parseCliVersion("2.1.331 (Claude Code)\n")).toBe("2.1.331");
    expect(parseCliVersion("Claude Code 2.1.0")).toBe("2.1.0");
  });

  it("reads no version from text with none in it", () => {
    expect(parseCliVersion("")).toBeNull();
    expect(parseCliVersion("command not found")).toBeNull();
  });

  it("falls back to the version the host has always sent", () => {
    expect(FALLBACK_CLAUDE_CODE_VERSION).toBe("2.1.337");
  });

  it("sends the installed version on the usage request, not a fixed one", () => {
    const src = readFileSync(new URL("./oauth-usage.ts", import.meta.url), "utf8");
    expect(src).toMatch(/"User-Agent": await usageUserAgent\(\)/);
    expect(src).not.toContain('"User-Agent": "claude-code/2.1.0"');
  });
});

describe("pingClaudeUsage and refreshUsageUserAgent", () => {
  it("refreshUsageUserAgent returns a fresh User-Agent string", async () => {
    const { refreshUsageUserAgent, usageUserAgent } = await usageModule();
    await usageUserAgent();
    const refreshed = await refreshUsageUserAgent();
    expect(typeof refreshed).toBe("string");
    expect(refreshed).toMatch(/^claude-code\//);
  });

  it("refreshUsageUserAgent replaces the cached User-Agent", async () => {
    const { refreshUsageUserAgent, usageUserAgent } = await usageModule();
    await usageUserAgent();
    const refreshed = await refreshUsageUserAgent();
    // After refresh, a new call to usageUserAgent should return the refreshed value
    const after = await usageUserAgent();
    expect(after).toBe(refreshed);
  });

  it("pingClaudeUsage returns a reading (live or stale) without throwing", async () => {
    stubFetch(async () => okResponse(LIVE_BODY));
    const { pingClaudeUsage } = await usageModule();
    const result = await pingClaudeUsage();
    expect(result).not.toBeNull();
    if (result) {
      expect(typeof result.sessionLeft).toBe("number");
      expect(typeof result.weekLeft).toBe("number");
      expect(typeof result.stale).toBe("boolean");
    }
  });

  it("pingClaudeUsage returns stale reading when live request fails", async () => {
    writeCache({
      sessionLeft: 50,
      weekLeft: 30,
      reset5h: FIVE_H,
      reset7d: SEVEN_D,
      fetchedAt: NOW - 6 * 60_000,
    });
    stubFetch(async () => new Response("down", { status: 503 }));
    const { pingClaudeUsage } = await usageModule();
    const result = await pingClaudeUsage();
    expect(result).toMatchObject({
      stale: true,
      sessionLeft: 50,
      weekLeft: 30,
    });
  });
});

describe("Claude usage: the cached reading answers without a request", () => {
  it("returns null and makes no request when nothing is stored", async () => {
    const fetchSpy = vi.fn(async () => okResponse(LIVE_BODY));
    stubFetch(fetchSpy);
    const mod = await usageModule();
    expect(mod.cachedClaudeUsage()).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns the last live reading with no request, fresh while it is within the throttle", async () => {
    stubFetch(async () => okResponse(LIVE_BODY));
    const mod = await usageModule();
    await mod.claudeOauthUsage();
    const fetchSpy = vi.fn(async () => okResponse(LIVE_BODY));
    stubFetch(fetchSpy);
    expect(mod.cachedClaudeUsage()).toMatchObject({ stale: false, reset5h: FIVE_H });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("marks the reading stale once it is older than the throttle, so the meter shows its age", async () => {
    stubFetch(async () => okResponse(LIVE_BODY));
    const mod = await usageModule();
    await mod.claudeOauthUsage();
    vi.setSystemTime(NOW + 5 * 60_000);
    expect(mod.cachedClaudeUsage()).toMatchObject({ stale: true, fetchedAt: NOW });
  });

  it("returns the saved reading after a restart, still with no request", async () => {
    stubFetch(async () => okResponse(LIVE_BODY));
    const first = await usageModule();
    await first.claudeOauthUsage();
    vi.unstubAllGlobals();
    vi.resetModules();
    const fetchSpy = vi.fn(async () => okResponse(LIVE_BODY));
    stubFetch(fetchSpy);
    const second = await usageModule();
    vi.setSystemTime(NOW + 5 * 60_000);
    expect(second.cachedClaudeUsage()).toMatchObject({ stale: true, fetchedAt: NOW });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
