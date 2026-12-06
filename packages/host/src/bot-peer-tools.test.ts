import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runBotToolCall, type BotToolContext } from "./bot-peer-tools.js";
import { newBotCallBudget } from "./bot-peers.js";
import type { IrisBot } from "./bots-schedules.js";

const bot = (id: string, name: string, mode: IrisBot["mode"] = "chat"): IrisBot => ({
  id,
  name,
  systemPrompt: "Be brief.",
  mode,
  webSearch: true,
  createdAt: 0,
});

const BOTS = [bot("a1", "Analyst"), bot("b2", "Writer"), bot("c3", "Coder", "repo")];

/** A tool context for the Analyst's turn, with a fake ask that records every question it receives. */
function context(over: Partial<BotToolContext> = {}) {
  const asked: string[] = [];
  const ctx: BotToolContext = {
    ownerId: "a1",
    listBots: () => BOTS,
    chain: ["a1"],
    budget: newBotCallBudget(),
    documents: [],
    ask: async (target, message) => {
      asked.push(`${target.name}: ${message}`);
      return { text: `${target.name} says hello`, ok: true, attachments: [] };
    },
    ...over,
  };
  return { ctx, asked };
}

let root: string;
let savedHome: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-peer-tools-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = root;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(root, { recursive: true, force: true });
});

describe("bot peer tools", () => {
  it("list_bots names the bots that can be asked, not the ones already waiting", async () => {
    const { ctx } = context();
    const text = await runBotToolCall("list_bots", {}, ctx);
    expect(text).toContain("Writer (chat bot)");
    expect(text).toContain("Coder (repo bot)");
    expect(text).not.toContain("Analyst");
  });

  it("ask_bot asks the named bot with the chain extended, and returns its answer", async () => {
    const { ctx, asked } = context();
    const text = await runBotToolCall("ask_bot", { bot: "writer", message: "Name a colour." }, ctx);
    expect(asked).toEqual(["Writer: Name a colour."]);
    expect(text).toBe("Writer answered:\nWriter says hello");
    expect(ctx.budget.left).toBe(3);
  });

  it("ask_bot passes the chain down, so the asked bot cannot ask back", async () => {
    const seen: string[][] = [];
    const { ctx } = context({
      ask: async (target, _message, chain) => {
        seen.push(chain);
        return { text: "ok", ok: true, attachments: [] };
      },
    });
    await runBotToolCall("ask_bot", { bot: "Writer", message: "hi" }, ctx);
    expect(seen).toEqual([["a1", "b2"]]);
  });

  it("ask_bot does not ask once the shared budget is spent", async () => {
    const { ctx, asked } = context({ budget: { left: 0 } });
    const text = await runBotToolCall("ask_bot", { bot: "Writer", message: "hi" }, ctx);
    expect(asked).toEqual([]);
    expect(text).toContain("already asked");
  });

  it("ask_bot needs a question", async () => {
    const { ctx, asked } = context();
    const text = await runBotToolCall("ask_bot", { bot: "Writer", message: "   " }, ctx);
    expect(asked).toEqual([]);
    expect(text).toContain("Write the question");
  });

  it("ask_bot reports a failed answer as a failure, not as a reply", async () => {
    const { ctx } = context({
      ask: async () => ({ text: "Could not answer: no pool", ok: false, attachments: [] }),
    });
    const text = await runBotToolCall("ask_bot", { bot: "Writer", message: "hi" }, ctx);
    expect(text).toContain("Writer could not answer");
  });

  it("create_document files the document under the asking bot and attaches it", async () => {
    const { ctx } = context();
    const text = await runBotToolCall(
      "create_document",
      { kind: "csv", title: "Numbers", sheets: [{ name: "N", columns: ["x"], rows: [[1]] }] },
      ctx,
    );
    expect(text).toMatch(/^Made Numbers\.csv/);
    expect(ctx.documents).toHaveLength(1);
    expect(ctx.documents[0]).toMatchObject({ filename: "Numbers.csv", mime: "text/csv" });
  });

  it("an unknown bot tool gets a plain answer", async () => {
    const { ctx } = context();
    expect(await runBotToolCall("launch_rockets", {}, ctx)).toBe("Unknown bot tool.");
  });
});
