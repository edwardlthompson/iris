import { describe, expect, it } from "vitest";
import { branchAtMessageId, branchCaps, planBranch } from "./branch-chat.js";

const store = (fork: Record<string, boolean | null>, sessions: Record<string, string> = {}) => ({
  canFork: (leg: string) => fork[leg] ?? null,
  get: (leg: string, chat: string) => sessions[`${leg}|${chat}`] ?? null,
});

describe("branchCaps", () => {
  it("is true only for legs that advertised fork", () => {
    const caps = branchCaps(store({ cursor: true, grok: false }), ["cursor", "grok", "codex"]);
    expect(caps).toEqual({ cursor: true, grok: false, codex: false });
  });
});

describe("planBranch", () => {
  it("refuses a leg that has not advertised fork", () => {
    expect(planBranch(store({ grok: false }, { "grok|c": "s" }), "grok", "c").ok).toBe(false);
    expect(planBranch(store({}, { "grok|c": "s" }), "grok", "c").ok).toBe(false);
  });
  it("refuses a chat that has no session yet", () => {
    const plan = planBranch(store({ cursor: true }), "cursor", "c");
    expect(plan).toMatchObject({ ok: false });
  });
  it("branches from the chat's own key when the leg can fork", () => {
    const plan = planBranch(store({ cursor: true }, { "cursor|c": "s1" }), "cursor", "c");
    expect(plan).toEqual({ ok: true, fromChatKey: "c" });
  });
});

describe("branchAtMessageId", () => {
  it("keeps a short id from the phone, trimmed", () => {
    expect(branchAtMessageId("  msg_step_7 ")).toBe("msg_step_7");
  });

  it("treats anything that is not a short non-empty string as no id, so the whole chat is copied", () => {
    expect(branchAtMessageId(undefined)).toBeNull();
    expect(branchAtMessageId(42)).toBeNull();
    expect(branchAtMessageId("   ")).toBeNull();
    expect(branchAtMessageId("x".repeat(201))).toBeNull();
  });
});
