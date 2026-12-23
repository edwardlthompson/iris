import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ProofReceiptSchema } from "../../../packages/protocol/src/proof-receipt.js";
// @ts-expect-error plain ESM browser module
import {
  createProofReceiptStore,
  formatJevBalance,
  proofReceiptHtml,
} from "../www/proof-receipt.js";

describe("Phone Proof Receipt card + Zod schema (#107)", () => {
  it("validates ProofReceiptSchema and spells out each requirement, the second check, the Jev balance and the Turbo choices, with no undo button of its own", () => {
    const sample = ProofReceiptSchema.parse({
      turnId: "turn-99",
      checklist: [
        { id: "R1", text: "Add adaptive speech rate", status: "met" },
        { id: "R2", text: "Sync Capacitor assets", status: "unmet" },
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

    expect(formatJevBalance(98_500)).toBe("98.5k");
    const html = proofReceiptHtml(sample);
    expect(html).toContain('aria-label="What this turn checked"');
    expect(html).toContain("Requirement 1:");
    expect(html).toContain("Add adaptive speech rate");
    expect(html).toContain("Done (checked)");
    expect(html).toContain("Requirement 2:");
    expect(html).toContain("Sync Capacitor assets");
    expect(html).toContain("Not done yet, needs a fix");
    expect(html).not.toContain("✓ R1");
    expect(html).not.toMatch(/>\s*R\d\s*</);
    expect(html).toContain(
      "Second check by a different model (jev-1.16.0) approved this turn · 142 ms · $0.002",
    );
    expect(html).toContain("Jev tokens left: 98.5k");
    expect(html).toContain('data-overrule-decision="dec-1a2b3c4d"');
    expect(html).toContain('data-overrule-choice="IndexedDB"');
    expect(html).not.toContain("data-undo-turn");
    expect(html).not.toContain("Undo");
  });

  it("accumulates live checklist, decisions, and receipt in createProofReceiptStore and uses zero raw hex in CSS", () => {
    const store = createProofReceiptStore();
    store.ingest({
      kind: "checklist",
      items: [{ id: "R1", text: "Task 1", status: "met" }],
      turnId: "t-1",
    });
    store.ingest({
      kind: "turbo_decision",
      decision: {
        id: "d1",
        question: "Q?",
        choices: ["A", "B"],
        chosen: "A",
        confidence: 0.9,
        model: "jev-1.16.0",
      },
    });
    store.ingest({
      kind: "proof_receipt",
      receipt: {
        approved: true,
        reviewerModel: "jev-1.16.0",
        reviewerKind: "jev",
        latencyMs: 90,
        costUsd: 0.002,
        round: 1,
        objections: [],
      },
    });
    const latest = store.latest();
    expect(latest?.turnId).toBe("t-1");
    expect(latest?.checklist).toHaveLength(1);
    expect(latest?.decisions).toHaveLength(1);
    expect(latest?.adversary?.reviewerModel).toBe("jev-1.16.0");

    const css = readFileSync(resolve(import.meta.dirname, "../www/css/ux-elements.css"), "utf8");
    const receiptCssSlice = css
      .slice(css.indexOf("/* Proof Receipt card"))
      .replace(/\/\*[\s\S]*?\*\//g, "");
    expect(receiptCssSlice).toContain("min-height: 44px");
    expect(receiptCssSlice).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
