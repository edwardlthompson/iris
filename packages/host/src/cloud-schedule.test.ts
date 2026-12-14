import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { CloudChatPaths } from "./cloud-route.js";
import {
  chooseScheduledCloudRun,
  cloudCapFromMessage,
  readCloudCapRecord,
  rememberCloudCap,
  setScheduledCloudSource,
  type ScheduledCloudInputs,
} from "./cloud-schedule.js";
import type { LadderModel } from "./model-ladder.js";

/** A cloud path: a pool model served by an API, not a local runtime. */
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

/** A model served on this PC. It is never a cloud path, so a scheduled cloud run never picks it. */
const LOCAL: LadderModel = {
  id: "pool:ollama/llama3",
  leg: "pool",
  level: "savings",
  label: "ollama/llama3",
  quota: "",
  remainingPct: 100,
};

let home = "";
let savedHome: string | undefined;
/** The AA scores the chooser ranks by. Each test sets them. */
let scores: Record<string, number> = {};

function inputs(
  spentTodayUsd: number,
  models: LadderModel[] = [cloud("claude-opus-4-8"), cloud("claude-opus-4-7")],
): ScheduledCloudInputs {
  return { models, scoresFor: () => scores, spentTodayUsd };
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-cloud-schedule-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = home;
  scores = {};
  setScheduledCloudSource(null);
});

afterEach(() => {
  setScheduledCloudSource(null);
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("the cloud cap the phone last sent", () => {
  it("has no record until a cloud message has come from the phone", () => {
    expect(readCloudCapRecord()).toBeNull();
  });

  it("reads the cap off a cloud message", () => {
    expect(cloudCapFromMessage({ cloudMode: "cloud", cloudDailyCapUsd: 5 })).toBe(5);
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    expect(readCloudCapRecord()?.cloudDailyCapUsd).toBe(5);
  });

  it("records no cap when a cloud message carries none, which is the phone's no-cap choice", () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    rememberCloudCap({ cloudMode: "cloud" });
    expect(readCloudCapRecord()?.cloudDailyCapUsd).toBeNull();
  });

  it("reads a cap that is not a positive number as no cap", () => {
    expect(cloudCapFromMessage({ cloudMode: "cloud", cloudDailyCapUsd: 0 })).toBeNull();
    expect(cloudCapFromMessage({ cloudMode: "cloud", cloudDailyCapUsd: "5" })).toBeNull();
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 0 });
    expect(readCloudCapRecord()?.cloudDailyCapUsd).toBeNull();
  });

  it("ignores a message that is not in Cloud mode, so a local prompt keeps the cap", () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    expect(cloudCapFromMessage({ cloudDailyCapUsd: 9 })).toBeUndefined();
    rememberCloudCap({ cloudDailyCapUsd: 9 });
    expect(readCloudCapRecord()?.cloudDailyCapUsd).toBe(5);
  });
});

describe("the cloud path a scheduled run takes", () => {
  it("refuses while the phone's cap has never been seen", async () => {
    setScheduledCloudSource(async () => inputs(0));
    const choice = await chooseScheduledCloudRun({
      threadId: "bot-nocap",
      text: "Summarise the news",
    });
    expect(choice.ok).toBe(false);
    if (!choice.ok) expect(choice.note).toMatch(/daily cloud cap/i);
  });

  it("takes a cloud path while the day's cap has room", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 50 });
    setScheduledCloudSource(async () => inputs(1));
    const choice = await chooseScheduledCloudRun({
      threadId: "bot-room",
      text: "Summarise the news",
    });
    expect(choice.ok).toBe(true);
    if (choice.ok) {
      expect(["pool:claude-opus-4-8", "pool:claude-opus-4-7"]).toContain(choice.model.id);
      expect(choice.reason.length).toBeGreaterThan(0);
    }
  });

  it("never picks a local model, even when it is the only one listed", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    setScheduledCloudSource(async () => inputs(0, [LOCAL]));
    const choice = await chooseScheduledCloudRun({
      threadId: "bot-local",
      text: "Summarise the news",
    });
    expect(choice.ok).toBe(false);
  });

  it("keeps the bot's thread on the path it first picked", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 50 });
    const paths = new CloudChatPaths();
    setScheduledCloudSource(async () => inputs(0));
    scores = {
      [canonicalModelKey("claude-opus-4-7")]: 90,
      [canonicalModelKey("claude-opus-4-8")]: 10,
    };
    const first = await chooseScheduledCloudRun({
      threadId: "bot-lock",
      text: "Summarise the news",
      paths,
    });
    expect(first.ok && first.model.id).toBe("pool:claude-opus-4-7");
    // The ranking now favours the other path. The locked thread keeps the first one.
    scores = {
      [canonicalModelKey("claude-opus-4-7")]: 10,
      [canonicalModelKey("claude-opus-4-8")]: 90,
    };
    const second = await chooseScheduledCloudRun({
      threadId: "bot-lock",
      text: "Summarise the news",
      paths,
    });
    expect(second.ok && second.model.id).toBe("pool:claude-opus-4-7");
    expect(paths.get("bot-lock")).toBe("pool:claude-opus-4-7");
  });

  it("refuses once the day's cap is spent", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    setScheduledCloudSource(async () => inputs(5));
    const choice = await chooseScheduledCloudRun({
      threadId: "bot-spent",
      text: "Summarise the news",
    });
    expect(choice.ok).toBe(false);
    if (!choice.ok) expect(choice.note).toMatch(/cloud cap is spent/i);
  });

  it("treats a cap of zero as no cap, so the day's spend does not stop it", async () => {
    rememberCloudCap({ cloudMode: "cloud" });
    setScheduledCloudSource(async () => inputs(999));
    const choice = await chooseScheduledCloudRun({
      threadId: "bot-nocapset",
      text: "Summarise the news",
    });
    expect(choice.ok).toBe(true);
  });

  it("refuses a local-only bot, whose run must not leave this PC", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    setScheduledCloudSource(async () => inputs(0));
    const choice = await chooseScheduledCloudRun({
      threadId: "bot-localonly",
      text: "Summarise the news",
      localOnly: true,
    });
    expect(choice.ok).toBe(false);
    if (!choice.ok) expect(choice.note).toMatch(/local-only/i);
  });

  it("honours a model the owner pinned, when that model is a cloud path", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    setScheduledCloudSource(async () => inputs(0));
    scores = {
      [canonicalModelKey("claude-opus-4-7")]: 90,
      [canonicalModelKey("claude-opus-4-8")]: 10,
    };
    const choice = await chooseScheduledCloudRun({
      threadId: "bot-pinned",
      text: "Summarise the news",
      manualId: "pool:claude-opus-4-8",
    });
    expect(choice.ok && choice.model.id).toBe("pool:claude-opus-4-8");
  });

  it("refuses while the cloud models are not loaded yet", async () => {
    rememberCloudCap({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    const choice = await chooseScheduledCloudRun({
      threadId: "bot-notready",
      text: "Summarise the news",
    });
    expect(choice.ok).toBe(false);
    if (!choice.ok) expect(choice.note).toMatch(/not loaded/i);
  });
});
