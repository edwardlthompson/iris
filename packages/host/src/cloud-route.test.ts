import { describe, expect, it } from "vitest";
import { canonicalModelKey } from "./benchmark-ladder.js";
import {
  CloudChatPaths,
  chooseCloudForPrompt,
  cloudNeedFor,
  isCloudPath,
  lockCloudRoute,
  pickCloudPath,
  type CloudRouteInput,
} from "./cloud-route.js";
import type { LadderModel } from "./model-ladder.js";
import type { PromptRoute } from "./route-prompt.js";

// BUILD_PLAN #29 and #31. Cloud mode picks a cloud path (a pool model served by an API) with chooseCloudPath, then
// locks the chat to it (acceptance criterion 5). CLI legs run on this PC, so they are never cloud paths.
function model(id: string, label: string, over: Partial<LadderModel> = {}): LadderModel {
  return { id, label, leg: "pool", level: "balanced", quota: "pool", remainingPct: 100, ...over };
}

const alpha = model("pool:venice/alpha-large", "Alpha Large");
const beta = model("pool:venice/beta-small", "Beta Small");
const local = model("pool:ollama/qwen-local", "Qwen local");
const cli = model("claude:sonnet-5.5", "Claude Sonnet 5.5", { leg: "claude" });
// On the AA coding list, so it has the coding capability. Alpha and Beta are chat-only.
const ergo = model("pool:venice/amazon-ergo", "Amazon Ergo");

const scores = {
  [canonicalModelKey("Alpha Large")]: 90,
  [canonicalModelKey("Beta Small")]: 60,
  [canonicalModelKey("Qwen local")]: 99,
  [canonicalModelKey("Claude Sonnet 5.5")]: 95,
  [canonicalModelKey("Amazon Ergo")]: 40,
};

const prices: Record<string, number> = { "Alpha Large": 10, "Beta Small": 1 };
const priceOf = (m: { label: string }) => prices[m.label];

function input(over: Partial<CloudRouteInput> = {}): CloudRouteInput {
  return {
    models: [alpha, beta, local, cli],
    category: "aa_reasoning",
    scores,
    remainingUsd: null,
    priceOf,
    ...over,
  };
}

describe("cloud paths", () => {
  it("counts a pool model served by an API as a cloud path, and not a local runtime or a CLI leg", () => {
    expect(isCloudPath(alpha)).toBe(true);
    expect(isCloudPath(local)).toBe(false);
    expect(isCloudPath(cli)).toBe(false);
  });

  it("needs coding for code categories and chat for the rest", () => {
    expect(cloudNeedFor("aa_coding_agent")).toBe("coding");
    expect(cloudNeedFor("aa_terminal_bench")).toBe("coding");
    expect(cloudNeedFor("aa_reasoning")).toBe("chat");
    expect(cloudNeedFor(undefined)).toBe("chat");
  });
});

describe("pickCloudPath", () => {
  it("picks the cloud path with the best AA score, and never a local or CLI model with a higher score", () => {
    const pick = pickCloudPath(input());
    expect(pick?.model.id).toBe(alpha.id);
    expect(pick?.reason).toMatch(/Alpha Large/);
  });

  it("needs a coding-capable path for a code prompt, even over a higher-scored chat-only one", () => {
    const out = pickCloudPath(input({ models: [alpha, ergo], category: "aa_coding_agent" }));
    expect(out?.model.id).toBe(ergo.id);
    expect(pickCloudPath(input({ models: [alpha, beta], category: "aa_coding_agent" }))).toBeNull();
  });

  it("skips a path with no quota left", () => {
    const out = pickCloudPath(input({ models: [{ ...alpha, remainingPct: 0 }, beta] }));
    expect(out?.model.id).toBe(beta.id);
  });

  it("skips a path priced over the budget that is left, and keeps one with no price", () => {
    const out = pickCloudPath(input({ remainingUsd: 5 }));
    expect(out?.model.id).toBe(beta.id);
  });

  it("gives no path when the budget is spent, so no cloud call starts", () => {
    expect(pickCloudPath(input({ remainingUsd: 0 }))).toBeNull();
    expect(pickCloudPath(input({ remainingUsd: -1 }))).toBeNull();
  });

  it("gives no path when no cloud model is funded", () => {
    expect(pickCloudPath(input({ models: [cli, local] }))).toBeNull();
  });

  it("honours a hand-picked cloud model over the ranking, and ignores a hand-picked CLI leg", () => {
    expect(pickCloudPath(input({ manualId: beta.id }))?.model.id).toBe(beta.id);
    expect(pickCloudPath(input({ manualId: cli.id }))?.model.id).toBe(alpha.id);
  });
});

describe("chooseCloudForPrompt: a chat stays on its cloud path (acceptance criterion 5)", () => {
  it("picks the best cloud path for a chat's first prompt", () => {
    const out = chooseCloudForPrompt(input());
    expect(out.ok && out.pick.model.id).toBe(alpha.id);
  });

  it("keeps the locked path even when another path scores higher", () => {
    const out = chooseCloudForPrompt(input({ lockedId: beta.id }));
    expect(out.ok && out.pick.model.id).toBe(beta.id);
    expect(out.ok && out.pick.reason).toMatch(/Locked to this chat/);
  });

  it("stops, and does not switch, when the locked path has no quota left", () => {
    const out = chooseCloudForPrompt(
      input({ lockedId: beta.id, models: [alpha, { ...beta, remainingPct: 0 }] }),
    );
    expect(out.ok).toBe(false);
    expect(!out.ok && out.note).toMatch(/Beta Small/);
    expect(!out.ok && out.note).toMatch(/no quota left/);
    expect(!out.ok && out.note).toMatch(/new chat/);
  });

  it("stops when the locked path cannot do the prompt's work", () => {
    const out = chooseCloudForPrompt(
      input({ lockedId: alpha.id, models: [alpha, ergo], category: "aa_coding_agent" }),
    );
    expect(out.ok).toBe(false);
    expect(!out.ok && out.note).toMatch(/cannot do coding work/);
  });

  it("stops when the locked path costs more than the budget left today", () => {
    const out = chooseCloudForPrompt(input({ lockedId: alpha.id, remainingUsd: 5 }));
    expect(out.ok).toBe(false);
    expect(!out.ok && out.note).toMatch(/budget left/);
  });

  it("a hand-picked cloud model overrides the lock, and the chat moves to it", () => {
    const out = chooseCloudForPrompt(input({ lockedId: alpha.id, manualId: beta.id }));
    expect(out.ok && out.pick.model.id).toBe(beta.id);
    expect(out.ok && out.pick.reason).toMatch(/Picked by hand/);
  });

  it("takes a new path when the locked model is no longer a cloud path", () => {
    const out = chooseCloudForPrompt(input({ lockedId: "pool:gone/model" }));
    expect(out.ok && out.pick.model.id).toBe(alpha.id);
  });

  it("gives no path when the cap is spent, even on the locked path", () => {
    const out = chooseCloudForPrompt(input({ lockedId: beta.id, remainingUsd: 0 }));
    expect(out.ok).toBe(false);
    expect(!out.ok && out.note).toMatch(/cap is spent/);
  });
});

describe("lockCloudRoute", () => {
  // A normal route that picked a CLI leg. A locked cloud route replaces the pick and drops the rungs.
  const base = {
    mode: "auto",
    preset: "balanced",
    pick: cli,
    stage1: null,
    note: "normal route",
    nothingFunded: false,
    sentText: "fix it",
    shape: {} as PromptRoute["shape"],
    rungs: [],
    rungIndex: 0,
  } as unknown as PromptRoute;

  it("locks the prompt to one cloud path with no rungs, so nothing falls back", () => {
    const route = lockCloudRoute(base, { ...input(), text: "fix it" });
    expect(route.locked).toBe(true);
    expect(route.pick.id).toBe(alpha.id);
    expect(route.rungs).toBeUndefined();
    expect(route.rungIndex).toBeUndefined();
    expect(route.nothingFunded).toBe(false);
    expect(route.note).toMatch(/Cloud mode/);
    expect(route.note).toMatch(/locked for this prompt/);
  });

  it("with no cloud path, marks the route nothing-funded and locked, so the run stops", () => {
    const route = lockCloudRoute(base, { ...input({ models: [cli] }), text: "fix it" });
    expect(route.nothingFunded).toBe(true);
    expect(route.locked).toBe(true);
    expect(route.rungs).toBeUndefined();
    expect(route.note).toMatch(/no cloud path/);
  });

  it("clears the nothing-funded flag of the normal route when a cloud path is found", () => {
    const stuck = { ...base, nothingFunded: true } as PromptRoute;
    const route = lockCloudRoute(stuck, { ...input(), text: "fix it" });
    expect(route.nothingFunded).toBe(false);
    expect(route.pick.id).toBe(alpha.id);
  });

  it("locks a chat to the path it is on, so the route uses that model", () => {
    const route = lockCloudRoute(base, { ...input({ lockedId: beta.id }), text: "fix it" });
    expect(route.pick.id).toBe(beta.id);
    expect(route.note).toMatch(/Locked to this chat/);
  });
});

describe("CloudChatPaths", () => {
  it("remembers the path each chat is locked to, and nothing for a chat that has none", () => {
    const paths = new CloudChatPaths();
    paths.set("chat-a", beta.id);
    paths.set("chat-b", alpha.id);
    expect(paths.get("chat-a")).toBe(beta.id);
    expect(paths.get("chat-b")).toBe(alpha.id);
    expect(paths.get("chat-c")).toBeUndefined();
  });

  it("releases every lock on reset, when the user changes the mode", () => {
    const paths = new CloudChatPaths();
    paths.set("chat-a", beta.id);
    paths.set("chat-b", alpha.id);
    paths.reset();
    expect(paths.get("chat-a")).toBeUndefined();
    expect(paths.get("chat-b")).toBeUndefined();
  });

  it("keeps a bounded number of chats, dropping the least recently set first", () => {
    const paths = new CloudChatPaths();
    for (let i = 0; i < 300; i += 1) paths.set(`chat-${i}`, beta.id);
    expect(paths.get("chat-0")).toBeUndefined();
    expect(paths.get("chat-99")).toBeUndefined();
    expect(paths.get("chat-100")).toBe(beta.id);
    expect(paths.get("chat-299")).toBe(beta.id);
  });
});
