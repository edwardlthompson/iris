import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { runBotTurn } from "./bot-run.js";
import { runScheduledRepoWorktree } from "./bot-worktree.js";
import { listSchedules, saveBot, saveSchedule } from "./bots-schedules.js";
import {
  rememberCloudCap,
  setScheduledCloudSource,
  type ScheduledCloudInputs,
} from "./cloud-schedule.js";
import type { LadderModel } from "./model-ladder.js";
import { runPoolTurn } from "./pool-runtime.js";
import { executeSchedule } from "./schedule-runner.js";
import { explicitLockPath } from "./workspace-lock.js";

// The bot turn, the plain pool turn and the repo worktree are replaced here, and the repo lock is set per test. What the
// schedule hands them is what these tests check.
vi.mock("./bot-run.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-run.js")>()),
  runBotTurn: vi.fn(),
}));
vi.mock("./pool-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pool-runtime.js")>()),
  runPoolTurn: vi.fn(),
}));
vi.mock("./bot-worktree.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-worktree.js")>()),
  runScheduledRepoWorktree: vi.fn(),
}));
vi.mock("./workspace-lock.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./workspace-lock.js")>()),
  explicitLockPath: vi.fn(() => null),
}));

function cloud(id: string): LadderModel {
  return {
    id: `pool:${id}`,
    leg: "pool",
    level: "balanced",
    label: id,
    quota: "",
    remainingPct: 100,
  };
}

const CLOUD_MODELS = [cloud("claude-opus-4-8"), cloud("claude-opus-4-7")];

const okReply = {
  ok: true,
  reply: {
    text: "done",
    model: "claude-opus-4-8",
    why: "Router pick",
    usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
    stopReason: "stop",
    fromVenice: false,
    documents: [],
  },
} as unknown as Awaited<ReturnType<typeof runBotTurn>>;

const okPool = {
  text: "done",
  model: "claude-opus-4-8",
  stopReason: "end_turn",
  steps: [],
  usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
} as unknown as Awaited<ReturnType<typeof runPoolTurn>>;

let home = "";
let savedHome: string | undefined;

function source(spentTodayUsd: number): () => Promise<ScheduledCloudInputs> {
  return async () => ({ models: CLOUD_MODELS, scoresFor: () => undefined, spentTodayUsd });
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-schedule-cloud-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = home;
  vi.mocked(runBotTurn).mockReset();
  vi.mocked(runBotTurn).mockResolvedValue(okReply);
  vi.mocked(runPoolTurn).mockReset();
  vi.mocked(runPoolTurn).mockResolvedValue(okPool);
  vi.mocked(runScheduledRepoWorktree).mockReset();
  vi.mocked(explicitLockPath).mockReturnValue(null);
  setScheduledCloudSource(null);
});

afterEach(() => {
  setScheduledCloudSource(null);
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("Run on cloud, saved with the schedule", () => {
  it("is off by default for a schedule that does not say", () => {
    saveSchedule({ name: "Morning", cron: "0 9 * * *", prompt: "Brief me" });
    expect(listSchedules()[0]?.runOnCloud).toBe(false);
  });

  it("saves the setting, keeps it when a save leaves it out, and turns it off when told", () => {
    const first = saveSchedule({
      name: "Morning",
      cron: "0 9 * * *",
      prompt: "Brief me",
      runOnCloud: true,
    });
    expect(listSchedules()[0]?.runOnCloud).toBe(true);
    saveSchedule({ id: first.id, name: "Morning", cron: "0 9 * * *", prompt: "Brief me" });
    expect(listSchedules()[0]?.runOnCloud).toBe(true);
    saveSchedule({
      id: first.id,
      name: "Morning",
      cron: "0 9 * * *",
      prompt: "Brief me",
      runOnCloud: false,
    });
    expect(listSchedules()[0]?.runOnCloud).toBe(false);
  });
});

describe("a scheduled run with Run on cloud off changes nothing", () => {
  it("runs the bot as before, passes no cloud path, and never asks for the cap or the models", async () => {
    const bot = saveBot({
      name: "Helper",
      systemPrompt: "Be brief.",
      mode: "chat",
      model: "venice/pinned",
    });
    saveSchedule({ name: "Brief", cron: "0 9 * * *", prompt: "Brief me", botId: bot.id });
    setScheduledCloudSource(async () => {
      throw new Error("the cloud source must not be read when the setting is off");
    });
    const sched = listSchedules()[0]!;
    const res = await executeSchedule(sched);
    expect(res.ok).toBe(true);
    expect(runBotTurn).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runBotTurn).mock.calls[0]?.[0].cloudPath).toBeUndefined();
  });
});

describe("a scheduled run with Run on cloud on", () => {
  it("takes the cloud path the choice made, with its reason", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 50 });
    setScheduledCloudSource(source(1));
    const bot = saveBot({ name: "Brief bot", systemPrompt: "Be brief.", mode: "chat" });
    saveSchedule({
      name: "Brief",
      cron: "0 9 * * *",
      prompt: "Brief me",
      botId: bot.id,
      runOnCloud: true,
    });
    const res = await executeSchedule(listSchedules()[0]!);
    expect(res.ok).toBe(true);
    expect(runBotTurn).toHaveBeenCalledTimes(1);
    const cloudPath = vi.mocked(runBotTurn).mock.calls[0]?.[0].cloudPath;
    expect(cloudPath?.id).toMatch(/^pool:claude-opus-4-/);
    expect(cloudPath?.reason.length).toBeGreaterThan(0);
  });

  it("stops at the day's cap, runs nothing, and says why in the schedule", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    setScheduledCloudSource(source(5));
    const bot = saveBot({ name: "Brief bot", systemPrompt: "Be brief.", mode: "chat" });
    saveSchedule({
      name: "Brief",
      cron: "0 9 * * *",
      prompt: "Brief me",
      botId: bot.id,
      runOnCloud: true,
    });
    const res = await executeSchedule(listSchedules()[0]!);
    expect(res.ok).toBe(false);
    expect(runBotTurn).not.toHaveBeenCalled();
    const sched = listSchedules()[0]!;
    expect(sched.lastStatus).toBe("error");
    expect(sched.lastSummary).toMatch(/cloud cap is spent/i);
  });

  it("refuses to run when the phone's cap has never reached this PC", async () => {
    setScheduledCloudSource(source(0));
    const bot = saveBot({ name: "Brief bot", systemPrompt: "Be brief.", mode: "chat" });
    saveSchedule({
      name: "Brief",
      cron: "0 9 * * *",
      prompt: "Brief me",
      botId: bot.id,
      runOnCloud: true,
    });
    const res = await executeSchedule(listSchedules()[0]!);
    expect(res.ok).toBe(false);
    expect(runBotTurn).not.toHaveBeenCalled();
    expect(res.text).toMatch(/daily cloud cap/i);
  });

  it("refuses a local-only bot, whose run must stay on this PC", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    setScheduledCloudSource(source(0));
    const bot = saveBot({
      name: "Local bot",
      systemPrompt: "Be brief.",
      mode: "chat",
      localOnly: true,
    });
    saveSchedule({
      name: "Brief",
      cron: "0 9 * * *",
      prompt: "Brief me",
      botId: bot.id,
      runOnCloud: true,
    });
    const res = await executeSchedule(listSchedules()[0]!);
    expect(res.ok).toBe(false);
    expect(runBotTurn).not.toHaveBeenCalled();
    expect(res.text).toMatch(/local-only/i);
  });

  it("runs a schedule with no bot on its cloud path through the pool", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 50 });
    setScheduledCloudSource(source(0));
    saveSchedule({ name: "Plain", cron: "0 9 * * *", prompt: "Brief me", runOnCloud: true });
    const res = await executeSchedule(listSchedules()[0]!);
    expect(res.ok).toBe(true);
    expect(runPoolTurn).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runPoolTurn).mock.calls[0]?.[1]).toMatch(/^pool:claude-opus-4-/);
  });

  it("runs a repo schedule's worktree on the cloud path the choice made", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 50 });
    setScheduledCloudSource(source(0));
    vi.mocked(explicitLockPath).mockReturnValue(home);
    vi.mocked(runScheduledRepoWorktree).mockResolvedValue({
      text: "done",
      model: "claude-opus-4-8",
      costUsd: 0,
      diff: "",
      steps: 0,
    });
    saveSchedule({
      name: "Repo",
      cron: "0 9 * * *",
      prompt: "Tidy the repo",
      mode: "repo",
      runOnCloud: true,
    });
    const res = await executeSchedule(listSchedules()[0]!);
    expect(res.ok).toBe(true);
    expect(runScheduledRepoWorktree).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runScheduledRepoWorktree).mock.calls[0]?.[0].modelId).toMatch(
      /^pool:claude-opus-4-/,
    );
    expect(runPoolTurn).not.toHaveBeenCalled();
  });

  it("switching the setting off releases the thread's path, so turning it on again picks afresh", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 50 });
    let scores: Record<string, number> = {
      [canonicalModelKey("claude-opus-4-7")]: 90,
      [canonicalModelKey("claude-opus-4-8")]: 10,
    };
    setScheduledCloudSource(async () => ({
      models: CLOUD_MODELS,
      scoresFor: () => scores,
      spentTodayUsd: 0,
    }));
    const bot = saveBot({ name: "Brief bot", systemPrompt: "Be brief.", mode: "chat" });
    const sched = saveSchedule({
      name: "Brief",
      cron: "0 9 * * *",
      prompt: "Brief me",
      botId: bot.id,
      runOnCloud: true,
    });
    await executeSchedule(listSchedules()[0]!);
    expect(vi.mocked(runBotTurn).mock.calls[0]?.[0].cloudPath?.id).toBe("pool:claude-opus-4-7");
    saveSchedule({
      id: sched.id,
      name: "Brief",
      cron: "0 9 * * *",
      prompt: "Brief me",
      botId: bot.id,
      runOnCloud: false,
    });
    await executeSchedule(listSchedules()[0]!);
    expect(vi.mocked(runBotTurn).mock.calls[1]?.[0].cloudPath).toBeUndefined();
    scores = {
      [canonicalModelKey("claude-opus-4-7")]: 10,
      [canonicalModelKey("claude-opus-4-8")]: 90,
    };
    saveSchedule({
      id: sched.id,
      name: "Brief",
      cron: "0 9 * * *",
      prompt: "Brief me",
      botId: bot.id,
      runOnCloud: true,
    });
    await executeSchedule(listSchedules()[0]!);
    expect(vi.mocked(runBotTurn).mock.calls[2]?.[0].cloudPath?.id).toBe("pool:claude-opus-4-8");
  });
});
