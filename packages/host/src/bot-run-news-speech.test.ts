import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import { runBotTurn } from "./bot-run.js";
import { clearProviderHolds } from "./bot-provider-holds.js";
import { readBotThread } from "./bot-threads.js";
import { selectBestBotModel } from "./bot-router.js";
import { listBots, saveBot, type IrisBot } from "./bots-schedules.js";
import { dispatchPushAlert } from "./push-subs.js";
import { publishTurnNotice } from "./turn-notice.js";

vi.mock("./turn-notice.js", () => ({
  publishTurnNotice: vi.fn(),
}));
vi.mock("./push-subs.js", () => ({
  dispatchPushAlert: vi.fn(async () => ({ sent: 0, failed: 0, results: [] })),
}));
vi.mock("./bot-fallback-legs.js", () => ({
  askCliLegs: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askOllamaDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askLlamacppDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
}));
vi.mock("./bot-router.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-router.js")>()),
  selectBestBotModel: vi.fn(),
}));

const NEWS_BRIEFING = [
  "### 1. Urgent Security Fixes",
  "- **Kotlin CVE-2026-53914 (High):** affects Android repos; bump to **2.4.20** ([NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-53914)).",
  "- **libjxl CVE-2026-158231 (High):** bump `point-and-shoot` straight to `v0.13.0`.",
].join("\n");

const PA_BRIEFING = [
  "## Morning Briefing",
  "**Calendar (today)**",
  "- **8:30 AM – 2:30 PM:** Puerto Rico Coffee Plantation tour",
  "**Mail that needs attention**",
  "1. **point-and-shoot PR #78:** needs review.",
  "",
  "<<<SPEECH>>>Good morning Edward. Today you have the Coffee Plantation tour, and point-and-shoot pull request needs review after an update to libjxl 0.13.0.<<<END_SPEECH>>>",
].join("\n");

let nextReply = NEWS_BRIEFING;
const sentBodies: string[] = [];

function streamed(model: string, text: string): Response {
  const data = (delta: Record<string, unknown>) =>
    `data: ${JSON.stringify({ id: "1", model, choices: [{ index: 0, delta }] })}\n\n`;
  return new Response(
    data({ role: "assistant", content: text }) +
      `data: ${JSON.stringify({ id: "1", model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\n` +
      "data: [DONE]\n\n",
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}

const fakeFetch = vi.fn(
  async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    if (String(input).endsWith("/v1/models")) {
      return new Response(JSON.stringify({ data: [{ id: "venice/good" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (String(input).endsWith("/json/list")) return new Response("", { status: 404 });
    sentBodies.push(String(init?.body ?? ""));
    return streamed("venice/good", nextReply);
  },
);

let homeDir = "";
let prevHome: string | undefined;

beforeEach(() => {
  prevHome = process.env.IRIS_HOME;
  homeDir = mkdtempSync(join(tmpdir(), "iris-bot-speech-"));
  process.env.IRIS_HOME = homeDir;
  writeFileSync(
    join(homeDir, "pool.json"),
    JSON.stringify({ baseUrl: "http://pool.test", masterKey: "k", model: "venice/good" }),
  );
  clearProviderHolds();
  vi.clearAllMocks();
  sentBodies.length = 0;
  nextReply = NEWS_BRIEFING;
  vi.stubGlobal("fetch", fakeFetch);
  vi.mocked(selectBestBotModel).mockResolvedValue({
    modelId: "venice/good",
    archetype: "chat",
    reason: "picked for test",
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (prevHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = prevHome;
  rmSync(homeDir, { recursive: true, force: true });
});

function makeBot(name: string): IrisBot {
  return saveBot({
    name,
    mode: "chat",
    systemPrompt: "Summarize updates.",
    model: "venice/good",
    approval: "ask",
    webSearch: false,
  });
}

function runTurn(bot: IrisBot, scheduled: boolean) {
  return runBotTurn({
    bot,
    text: "Run morning briefing",
    scheduled,
    chain: [bot.id],
    budget: newBotCallBudget(),
    listBots,
    onPeer: () => undefined,
  });
}

describe("runBotTurn briefing speech output", () => {
  it("instructs News Bot, strips version/CVE noise, writes speech entry, and notifies", async () => {
    const bot = makeBot("News Bot");
    const res = await runTurn(bot, true);
    if (!res.ok) throw new Error(res.error);

    expect(sentBodies.join("\n")).toContain("Do NOT include version numbers");
    const thread = readBotThread(bot.id, 10) as Array<Record<string, unknown>>;
    const speech = thread.find((e) => e.kind === "speech" && e.speech === true);
    expect(speech).toBeDefined();
    const text = String(speech?.text ?? "");
    expect(text.startsWith("Good morning Edward")).toBe(true);
    expect(text.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(75);
    expect(text).not.toMatch(/https?:\/\/|[*_`#[\]|]|CVE-|2\.4\.20|0\.13\.0/);
    expect(text).toContain("Kotlin");
    expect(text).toContain("libjxl");
    expect(publishTurnNotice).toHaveBeenCalledWith("Iris · News Bot", text, { desktop: false });
    expect(dispatchPushAlert).toHaveBeenCalledWith("Iris · News Bot", text);
  });

  it("instructs Personal Assistant, extracts & strips tagged speech block, and sanitizes version numbers", async () => {
    nextReply = PA_BRIEFING;
    const bot = makeBot("Personal Assistant");
    const res = await runTurn(bot, true);
    if (!res.ok) throw new Error(res.error);

    expect(sentBodies.join("\n")).toContain("<<<SPEECH>>>");
    expect(res.reply.text).not.toContain("<<<SPEECH>>>");
    expect(res.reply.text).not.toContain("<<<END_SPEECH>>>");
    const thread = readBotThread(bot.id, 10) as Array<Record<string, unknown>>;
    const speech = thread.find((e) => e.kind === "speech" && e.speech === true);
    expect(speech).toBeDefined();
    const text = String(speech?.text ?? "");
    expect(text.startsWith("Good morning Edward")).toBe(true);
    expect(text).toContain("Coffee Plantation");
    expect(text).toContain("libjxl");
    expect(text).not.toMatch(/0\.13\.0|<<<SPEECH>>>/);
    expect(publishTurnNotice).toHaveBeenCalledWith("Iris · Personal Assistant", text, {
      desktop: false,
    });
    expect(dispatchPushAlert).toHaveBeenCalledWith("Iris · Personal Assistant", text);
  });

  it("does not emit speech entries for interactive chat turns or other scheduled bots", async () => {
    const pa = makeBot("Personal Assistant");
    const chatRes = await runTurn(pa, false);
    if (!chatRes.ok) throw new Error(chatRes.error);
    expect(readBotThread(pa.id, 10)).toHaveLength(0);
    expect(publishTurnNotice).not.toHaveBeenCalled();
    expect(dispatchPushAlert).not.toHaveBeenCalled();

    const otherBot = makeBot("Argus Report");
    const otherRes = await runTurn(otherBot, true);
    if (!otherRes.ok) throw new Error(otherRes.error);
    expect(readBotThread(otherBot.id, 10)).toHaveLength(0);
    expect(publishTurnNotice).not.toHaveBeenCalled();
    expect(dispatchPushAlert).not.toHaveBeenCalled();
  });
});
