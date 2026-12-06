import { describe, expect, it } from "vitest";
import type { IrisBot } from "./bots-schedules.js";
import { botPeers, lookupPeer, MAX_BOT_CALLS, newBotCallBudget } from "./bot-peers.js";

const bot = (id: string, name: string, mode: IrisBot["mode"] = "chat"): IrisBot => ({
  id,
  name,
  systemPrompt: "Be brief.",
  mode,
  webSearch: true,
  createdAt: 0,
});

const BOTS = [bot("a1", "Analyst"), bot("b2", "Writer"), bot("c3", "Coder", "repo")];

describe("bot peers", () => {
  it("lists every bot that is not already waiting in the chain", () => {
    expect(botPeers(BOTS, ["a1"]).map((b) => b.name)).toEqual(["Writer", "Coder"]);
  });

  it("finds a bot by name, ignoring case and spacing, or by id", () => {
    const byName = lookupPeer({
      bots: BOTS,
      ref: " writer ",
      chain: ["a1"],
      budget: newBotCallBudget(),
    });
    expect(byName).toMatchObject({ ok: true, bot: { id: "b2" } });
    const byId = lookupPeer({ bots: BOTS, ref: "c3", chain: ["a1"], budget: newBotCallBudget() });
    expect(byId).toMatchObject({ ok: true, bot: { id: "c3" } });
  });

  it("refuses a bot that is already waiting on the answer, so a chain cannot loop", () => {
    const hit = lookupPeer({
      bots: BOTS,
      ref: "Analyst",
      chain: ["a1", "b2"],
      budget: newBotCallBudget(),
    });
    expect(hit.ok).toBe(false);
    expect(hit.ok ? "" : hit.reason).toContain("already waiting");
  });

  it("stops a chain at three bots", () => {
    const hit = lookupPeer({
      bots: BOTS,
      ref: "Coder",
      chain: ["a1", "b2", "x9"],
      budget: newBotCallBudget(),
    });
    expect(hit.ok).toBe(false);
    expect(hit.ok ? "" : hit.reason).toContain("too deep");
  });

  it("stops when the turn has spent its shared ask budget", () => {
    const budget = { left: 0 };
    const hit = lookupPeer({ bots: BOTS, ref: "Writer", chain: ["a1"], budget });
    expect(hit.ok).toBe(false);
    expect(hit.ok ? "" : hit.reason).toContain(String(MAX_BOT_CALLS));
  });

  it("answers an unknown or empty name with a message the model can act on", () => {
    const unknown = lookupPeer({
      bots: BOTS,
      ref: "Nobody",
      chain: ["a1"],
      budget: newBotCallBudget(),
    });
    expect(unknown.ok ? "" : unknown.reason).toContain("list_bots");
    const empty = lookupPeer({ bots: BOTS, ref: "  ", chain: ["a1"], budget: newBotCallBudget() });
    expect(empty.ok).toBe(false);
  });
});
