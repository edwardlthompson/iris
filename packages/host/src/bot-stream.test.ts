import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import {
  appendThinking,
  liveReplySender,
  runBotTurn,
  THINKING_CAP,
  type LiveBotReply,
} from "./bot-run.js";
import { listBots, saveBot } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";

/** The answer the stub proxy streams: reasoning deltas, then answer deltas, as server-sent events. */
function streamed(chunks: Array<{ thought: string } | { text: string }>): Response {
  const lines: string[] = [];
  for (const c of chunks) {
    const delta = "thought" in c ? { reasoning_content: c.thought } : { content: c.text };
    lines.push(`data: ${JSON.stringify({ model: "venice/good", choices: [{ delta }] })}`, "");
  }
  lines.push(
    `data: ${JSON.stringify({ model: "venice/good", choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } })}`,
    "",
    "data: [DONE]",
    "",
  );
  return new Response(lines.join("\n"), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/** Stands in for fetch, so no request leaves the test. */
const fakeFetch = vi.fn(async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
  if (String(input).endsWith("/v1/models")) return json({ data: [{ id: "venice/good" }] });
  return streamed([{ thought: "Let me see." }, { text: "Hel" }, { text: "lo" }]);
});

let home = "";
let savedHome: string | undefined;
let savedKey: string | undefined;
let savedVenice: string | undefined;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "iris-bot-stream-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  // No Venice key, so a fallback to Venice cannot reach the real API from a test.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-stream-test\n");
  writeFileSync(
    join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: "http://iris-proxy.test",
      monthlyCapUsd: 5,
      defaultModel: "venice/good",
    }),
  );
  vi.stubGlobal("fetch", fakeFetch);
  fakeFetch.mockClear();
  await probePoolStatus({ fresh: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVenice === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVenice;
  rmSync(home, { recursive: true, force: true });
});

describe("a bot reply reports its progress while the model writes it", () => {
  it("reports waiting, then thinking, then the reply as it arrives", async () => {
    const bot = saveBot({
      name: "Eye",
      systemPrompt: "Be brief.",
      mode: "chat",
      model: "venice/good",
    });
    const states: LiveBotReply[] = [];
    const res = await runBotTurn({
      bot,
      text: "Hello",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
      onLive: (live) => states.push({ ...live }),
    });
    if (!res.ok) throw new Error(res.error);
    expect(res.reply.text).toBe("Hello");
    const phases = states.map((s) => s.phase).filter((p, i, all) => i === 0 || p !== all[i - 1]);
    expect(phases).toEqual(["waiting", "thinking", "writing"]);
    expect(states.find((s) => s.phase === "thinking")?.since).toBeGreaterThan(0);
    expect(states.at(-1)).toMatchObject({ phase: "writing", text: "Hello", model: "venice/good" });
  });

  it("names the model before the first call, and streams the reasoning and keeps it with the reply", async () => {
    const bot = saveBot({
      name: "Eye",
      systemPrompt: "Be brief.",
      mode: "chat",
      model: "venice/good",
    });
    const states: LiveBotReply[] = [];
    const res = await runBotTurn({
      bot,
      text: "Hello",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
      onLive: (live) => states.push({ ...live }),
    });
    if (!res.ok) throw new Error(res.error);
    expect(states[0]).toMatchObject({ phase: "waiting", model: "venice/good", thinking: "" });
    expect(states.at(-1)?.thinking).toBe("Let me see.");
    expect(res.reply.thinking).toBe("Let me see.");
  });
});

describe("the reasoning kept for one reply is capped", () => {
  it("appends in order and stops at the cap, keeping the start", () => {
    expect(appendThinking("", "ab")).toBe("ab");
    expect(appendThinking("ab", "cd")).toBe("abcd");
    const full = "x".repeat(THINKING_CAP);
    expect(appendThinking(full, "more")).toBe(full);
    expect(appendThinking("x".repeat(THINKING_CAP - 2), "yyyy")).toHaveLength(THINKING_CAP);
  });
});

describe("a live reply goes out at most every 250 milliseconds", () => {
  const at = (phase: LiveBotReply["phase"], text = ""): LiveBotReply => ({
    phase,
    since: 0,
    text,
    model: "venice/good",
    thinking: "",
  });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sends the first state at once, then the newest state once the window has passed", () => {
    const sent: Array<LiveBotReply | null> = [];
    const sender = liveReplySender((live) => sent.push(live));
    sender.update(at("waiting"));
    expect(sent).toHaveLength(1);
    sender.update(at("thinking"));
    sender.update(at("writing", "Hel"));
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(249);
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ phase: "writing", text: "Hel" });
  });

  it("a null state goes out at once and drops a state still waiting to go", () => {
    const sent: Array<LiveBotReply | null> = [];
    const sender = liveReplySender((live) => sent.push(live));
    sender.update(at("thinking"));
    sender.update(at("writing", "Hel"));
    sender.update(null);
    expect(sent.at(-1)).toBeNull();
    const count = sent.length;
    vi.advanceTimersByTime(1000);
    expect(sent).toHaveLength(count);
  });
});
