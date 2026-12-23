// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ProofReceiptSchema } from "../../../packages/protocol/src/proof-receipt.js";
import { renderChat } from "../www/chat-ui.js";
import { renderQueue } from "../www/bars-ui.js";
// @ts-expect-error plain ESM browser module
import { requirementRows, requirementsSummary } from "../www/proof-receipt.js";
// @ts-expect-error plain ESM browser module
import { turnOptionsHtml } from "../www/turn-options.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

const receipt = ProofReceiptSchema.parse({
  turnId: "turn-99",
  checklist: [
    { id: "R1", text: "Add adaptive speech rate", status: "met" },
    { id: "R2", text: "Sync Capacitor assets", status: "unmet" },
    { id: "R3", text: "Write the changelog", status: "deferred" },
    { id: "R4", text: "Tidy imports", status: "pending" },
  ],
  adversary: {
    approved: true,
    reviewerModel: "jev-1.16.0",
    reviewerKind: "jev",
    latencyMs: 142,
    costUsd: 0.002,
    round: 1,
    jevTokensRemaining: 98_500,
    objections: [],
  },
  decisions: [
    {
      id: "dec-1a2b3c4d",
      question: "Which storage layer should cache lastUsage?",
      choices: ["localStorage", "IndexedDB"],
      chosen: "localStorage",
      confidence: 0.93,
      model: "jev-1.16.0",
    },
  ],
});

/** A stand-in for the action bar element: renderQueue writes its HTML and wires its click handler. */
function makeBar() {
  return {
    innerHTML: "",
    onclick: null as null | ((ev: unknown) => void),
    classList: { toggle() {} },
    querySelector: () => null,
  };
}

describe("each requirement is spelled out, with its status in words", () => {
  it("turns R1 to R4 into numbered rows that say what each status means", () => {
    const rows = requirementRows(receipt.checklist);
    expect(rows[0]).toMatchObject({
      number: 1,
      label: "Requirement 1",
      text: "Add adaptive speech rate",
      statusWords: "Done (checked)",
      tone: "ok",
    });
    expect(rows[1]).toMatchObject({
      number: 2,
      statusWords: "Not done yet, needs a fix",
      tone: "bad",
    });
    expect(rows[2]).toMatchObject({
      number: 3,
      statusWords: "Deferred, left for later",
      tone: "warn",
    });
    expect(rows[3]).toMatchObject({ number: 4, statusWords: "Not checked yet", tone: "muted" });
  });

  it("says how many requirements are done, and nothing when there are none", () => {
    expect(requirementsSummary(receipt.checklist)).toBe("1 of 4 requirements done");
    expect(requirementsSummary([])).toBe("");
  });
});

describe("the end-of-turn line sits in the action bar, not under the reply", () => {
  it("the reply has no Turn options button, no Regen and no requirement count", () => {
    const itemsEl = document.createElement("div");
    const emptyEl = document.createElement("div");
    renderChat(
      [
        { k: "human", t: "add speech rate", body: "add speech rate" },
        { k: "assistant", t: "done", body: "Done." },
      ],
      itemsEl,
      emptyEl,
      {},
    );
    expect(itemsEl.querySelectorAll("[data-turn-menu]")).toHaveLength(0);
    expect(itemsEl.querySelectorAll("[data-regen-msg]")).toHaveLength(0);
    expect(itemsEl.textContent).not.toContain("Turn options");
    expect(itemsEl.textContent).not.toContain("requirements done");
    expect(itemsEl.querySelectorAll(".proofReceipt")).toHaveLength(0);
    expect(itemsEl.querySelectorAll(".followChip")).toHaveLength(0);
  });

  it("once the agent is done, the action bar shows the checkpoint, the requirement count and one Turn options button", () => {
    const bar = makeBar();
    const actions: unknown[] = [];
    renderQueue(
      bar as never,
      { endOfTurn: true, lastCheckpoint: { id: "9ce68573" }, receipt },
      (a: unknown) => actions.push(a),
    );
    expect(bar.innerHTML).toContain("Checkpoint ready (9ce68573) · 1 of 4 requirements done");
    expect(bar.innerHTML.match(/data-turn-footer/g)).toHaveLength(1);
    expect(bar.innerHTML).not.toMatch(/data-diff|data-checkpoints|data-rewind=|Undo turn/);
    bar.onclick?.({ target: { closest: () => ({ dataset: { turnFooter: "" } }) } });
    expect(actions).toEqual([{ action: "turnMenu" }]);
  });

  it("says Turn finished when the turn left no checkpoint and no receipt", () => {
    const bar = makeBar();
    renderQueue(bar as never, { endOfTurn: true }, () => {});
    expect(bar.innerHTML).toContain("Turn finished");
    expect(bar.innerHTML.match(/data-turn-footer/g)).toHaveLength(1);
  });

  it("shows nothing in the action bar while the agent is still running", () => {
    const bar = makeBar();
    renderQueue(
      bar as never,
      { endOfTurn: false, lastCheckpoint: { id: "9ce68573" }, receipt },
      () => {},
    );
    expect(bar.innerHTML).not.toContain("data-turn-footer");
    expect(bar.innerHTML).not.toContain("Checkpoint ready");
  });
});

describe("the turn options menu holds everything, with one undo and one run-again", () => {
  it("lists the requirements, the review, the changes, the next steps and exactly one Undo this turn", () => {
    const html = turnOptionsHtml({
      receipt,
      turnId: "turn-99",
      checkpointId: "cp1",
      escalate: true,
      followUps: true,
    });
    expect(html).toContain('aria-label="Turn options"');
    expect(html).toContain("Requirement 1:");
    expect(html).toContain("Second check by a different model (jev-1.16.0) approved this turn");
    expect(html.match(/data-turn-undo="turn-99"/g)).toHaveLength(1);
    expect(html).toContain("Undo this turn");
    expect(html).toContain("Puts the files back to how they were before this turn");
    expect(html).not.toMatch(/data-turn-checkpoint=/);
    expect(html).not.toMatch(/data-rewind|data-undo-turn/);
    expect(html).toContain("data-turn-diff");
    expect(html).toContain("Review changed files");
    expect(html).toContain("data-turn-checkpoints");
    expect(html).toContain("All checkpoints");
    expect(html).toContain("Run on a stronger model");
    expect(html).toContain("Simplify");
    expect(html).toContain("Turn into Schedule");
  });

  it("undoes through the checkpoint when the turn has no id of its own, and offers no next steps when they are off", () => {
    const html = turnOptionsHtml({
      receipt: null,
      turnId: "",
      checkpointId: "cp1234",
      escalate: false,
      followUps: false,
    });
    expect(html).toContain('data-turn-checkpoint="cp1234"');
    expect(html).not.toMatch(/data-turn-undo=/);
    expect(html).not.toContain("Requirement 1");
    expect(html).not.toContain("Run on a stronger model");
    expect(html).not.toContain("Simplify");
  });

  it("says there is nothing to undo when there is neither a turn id nor a checkpoint", () => {
    const html = turnOptionsHtml({
      receipt: null,
      turnId: "",
      checkpointId: "",
      escalate: false,
      followUps: false,
    });
    expect(html).toContain("Nothing to undo for this turn");
    expect(html).not.toMatch(/data-turn-undo=|data-turn-checkpoint=/);
  });

  it("offers Run the last prompt again first, and leaves the Try again block out when there is no prompt", () => {
    const html = turnOptionsHtml({
      receipt: null,
      turnId: "",
      checkpointId: "",
      escalate: false,
      followUps: false,
      regen: true,
    });
    expect(html.match(/data-turn-regen/g)).toHaveLength(1);
    expect(html).toContain("Run the last prompt again");
    expect(html).toContain("The current reply stays in the chat");
    expect(html).toContain("Try again");
    const none = turnOptionsHtml({
      receipt: null,
      turnId: "",
      checkpointId: "",
      escalate: false,
      followUps: false,
    });
    expect(none).not.toMatch(/data-turn-regen|Try again/);
  });
});

describe("the menu can be closed from inside it", () => {
  it("ends with a Close button that dismisses the menu", () => {
    const html = turnOptionsHtml({
      receipt: null,
      turnId: "",
      checkpointId: "",
      escalate: false,
      followUps: false,
    });
    expect(html).toMatch(/<button[^>]*data-turn-close[^>]*>Close<\/button>/);
  });
});

describe("the reply and the handlers match the new layout", () => {
  it("the reply has no Regen, and the menu's Run again is handled in boot.js", () => {
    const chat = readFileSync(join(www, "chat-ui.js"), "utf8");
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    expect(chat).not.toContain("data-regen-msg");
    expect(chat).not.toContain("data-turn-menu");
    expect(boot).toContain("#sheet [data-turn-regen]");
    expect(boot).not.toContain('"[data-turn-menu]"');
    expect(boot).not.toContain('"[data-regen-msg]"');
  });
});

describe("the turn options styles", () => {
  it("gives the new buttons 44px touch targets, uses no raw hex colour, and keeps no styles for the removed reply bar", () => {
    const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    const block = css.slice(css.indexOf("/* Turn options")).replace(/\/\*[\s\S]*?\*\//g, "");
    expect(block).toContain(".turnOptionsBtn");
    expect(block).toMatch(/\.turnOptionsBtn[^}]*min-height: 44px/);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(block).not.toMatch(/\.turnBar(Note)?\s*\{/);
  });
});
