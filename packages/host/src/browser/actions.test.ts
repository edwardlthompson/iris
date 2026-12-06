import { describe, expect, it, vi } from "vitest";
import type { ApprovalLevel } from "../approval-ladder.js";
import { actionClass, runPageAction, type PageAction, type PageSession } from "./actions.js";
import { PAGE_TEXT_LIMIT } from "./read.js";

const domains = ["example.com"];

/** Whether a read and an act ask the owner at each level, by the approval ladder. */
const LADDER: { level: ApprovalLevel; readAsks: boolean; actAsks: boolean }[] = [
  { level: "turbo", readAsks: false, actAsks: false },
  { level: "auto", readAsks: false, actAsks: true },
  { level: "ask", readAsks: false, actAsks: true },
  { level: "ultra", readAsks: true, actAsks: true },
];

function fakeSession(text = "Page text") {
  const perform = vi.fn<(action: PageAction) => Promise<string>>(async () => text);
  const isSecret = vi.fn<(selector: string) => Promise<boolean>>(async () => false);
  const session: PageSession = {
    currentUrl: () => "https://example.com/page",
    perform,
    isSecret,
    close: async () => undefined,
  };
  return { perform, isSecret, session };
}

describe("actionClass", () => {
  it("counts a read as a read, and a click or a typed value as an act", () => {
    expect(actionClass({ op: "read" })).toBe("read");
    expect(actionClass({ op: "click", selector: "#buy" })).toBe("act");
    expect(actionClass({ op: "type", selector: "#q", text: "hi" })).toBe("act");
  });
});

describe("runPageAction", () => {
  it("runs a read at Ask without asking the owner", async () => {
    const { perform, session } = fakeSession("Hello");
    const askPhone = vi.fn(async () => false);
    const out = await runPageAction({
      action: { op: "read" },
      domains,
      level: "ask",
      askPhone,
      session,
    });
    expect(out).toEqual({ ok: true, text: "Hello", truncated: false });
    expect(askPhone).not.toHaveBeenCalled();
    expect(perform).toHaveBeenCalledTimes(1);
  });

  it("holds a click at Ask until the owner approves it", async () => {
    const { perform, session } = fakeSession("After click");
    const askPhone = vi.fn(async () => false);
    const click: PageAction = { op: "click", selector: "#buy" };

    const denied = await runPageAction({ action: click, domains, level: "ask", askPhone, session });
    expect(denied.ok).toBe(false);
    expect(askPhone).toHaveBeenCalledWith("Click #buy");
    expect(perform).not.toHaveBeenCalled();

    askPhone.mockResolvedValueOnce(true);
    const approved = await runPageAction({
      action: click,
      domains,
      level: "ask",
      askPhone,
      session,
    });
    expect(approved).toEqual({ ok: true, text: "After click", truncated: false });
    expect(perform).toHaveBeenCalledWith(click);
  });

  it("runs a click at Turbo without asking", async () => {
    const { perform, session } = fakeSession();
    const askPhone = vi.fn(async () => false);
    const out = await runPageAction({
      action: { op: "click", selector: "#go" },
      domains,
      level: "turbo",
      askPhone,
      session,
    });
    expect(out.ok).toBe(true);
    expect(askPhone).not.toHaveBeenCalled();
    expect(perform).toHaveBeenCalledTimes(1);
  });

  it("refuses to type into a password field, and types nothing", async () => {
    const { perform, isSecret, session } = fakeSession();
    isSecret.mockResolvedValueOnce(true);
    const askPhone = vi.fn(async () => true);
    const out = await runPageAction({
      action: { op: "type", selector: "#pw", text: "hunter2" },
      domains,
      level: "turbo",
      askPhone,
      session,
    });
    expect(out).toEqual({ ok: false, reason: expect.stringMatching(/password/) });
    expect(perform).not.toHaveBeenCalled();
    expect(askPhone).not.toHaveBeenCalled();
  });

  it("refuses an action with no selector", async () => {
    const { perform, session } = fakeSession();
    const out = await runPageAction({
      action: { op: "click", selector: "  " },
      domains,
      level: "turbo",
      askPhone: async () => true,
      session,
    });
    expect(out.ok).toBe(false);
    expect(perform).not.toHaveBeenCalled();
  });

  it("caps the text after an action and says that it was cut", async () => {
    const { session } = fakeSession("y".repeat(PAGE_TEXT_LIMIT + 10));
    const out = await runPageAction({
      action: { op: "read" },
      domains,
      level: "turbo",
      askPhone: async () => true,
      session,
    });
    expect(out).toEqual({ ok: true, text: "y".repeat(PAGE_TEXT_LIMIT), truncated: true });
  });

  it("reports a failed action as a reason, not a crash", async () => {
    const session: PageSession = {
      perform: async () => {
        throw new Error("No element matches #gone.");
      },
      currentUrl: () => "https://example.com/page",
      isSecret: async () => false,
      close: async () => undefined,
    };
    const out = await runPageAction({
      action: { op: "click", selector: "#gone" },
      domains,
      level: "turbo",
      askPhone: async () => true,
      session,
    });
    expect(out).toEqual({ ok: false, reason: "No element matches #gone." });
  });

  it("reports a password check that fails as a reason, and types nothing", async () => {
    const { perform, isSecret, session } = fakeSession();
    isSecret.mockRejectedValueOnce(new Error("No element matches #pw."));
    const out = await runPageAction({
      action: { op: "type", selector: "#pw", text: "x" },
      domains,
      level: "turbo",
      askPhone: async () => true,
      session,
    });
    expect(out).toEqual({ ok: false, reason: "No element matches #pw." });
    expect(perform).not.toHaveBeenCalled();
  });

  it("refuses an action when the page has moved off the allowlist", async () => {
    const { perform, session } = fakeSession();
    const moved: PageSession = { ...session, currentUrl: () => "https://tracker.net/" };
    const out = await runPageAction({
      action: { op: "read" },
      domains,
      level: "turbo",
      askPhone: async () => true,
      session: moved,
    });
    expect(out).toEqual({ ok: false, reason: expect.stringMatching(/allowlist/) });
    expect(perform).not.toHaveBeenCalled();
  });

  it.each(LADDER)(
    "at $level, a read asks $readAsks and an act asks $actAsks",
    async ({ level, readAsks, actAsks }) => {
      const reader = fakeSession("text");
      const askRead = vi.fn(async () => false);
      await runPageAction({
        action: { op: "read" },
        domains,
        level,
        askPhone: askRead,
        session: reader.session,
      });
      expect(askRead).toHaveBeenCalledTimes(readAsks ? 1 : 0);

      const actor = fakeSession("text");
      const askAct = vi.fn(async () => false);
      await runPageAction({
        action: { op: "click", selector: "#go" },
        domains,
        level,
        askPhone: askAct,
        session: actor.session,
      });
      expect(askAct).toHaveBeenCalledTimes(actAsks ? 1 : 0);
    },
  );

  it("holds a read at Ultra until the owner approves it", async () => {
    const { perform, session } = fakeSession("Visible text");
    const askPhone = vi.fn(async () => false);
    const out = await runPageAction({
      action: { op: "read" },
      domains,
      level: "ultra",
      askPhone,
      session,
    });
    expect(out.ok).toBe(false);
    expect(askPhone).toHaveBeenCalledWith("Read the page");
    expect(perform).not.toHaveBeenCalled();
  });

  it("asks before a typed value, and leaves the typed text out of the question", async () => {
    const { perform, session } = fakeSession();
    const askPhone = vi.fn(async () => false);
    const out = await runPageAction({
      action: { op: "type", selector: "#q", text: "my private note" },
      domains,
      level: "ask",
      askPhone,
      session,
    });
    expect(out.ok).toBe(false);
    expect(askPhone).toHaveBeenCalledWith("Type into #q");
    expect(perform).not.toHaveBeenCalled();
  });
});
