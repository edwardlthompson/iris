import { describe, expect, it } from "vitest";
import { POOL_TOOLS, selectScopedTools } from "../pool-tools.js";
import { validateFinishTurn } from "./finish.js";
import { extractRequirementsChecklist, formatChecklistSystemPrompt } from "./requirements.js";

describe("Deterministic requirements checklist + finish_turn ledger contract (#100)", () => {
  it("extracts numbered, bulleted, and multi-clause requirements while ignoring fenced code", () => {
    const prompt = [
      "Please complete all three updates:",
      "1. Add date formatting to unified-chat.ts",
      "2. Update chat-ui.js legacy header parser",
      "3. Add unit tests in turn-timestamps.test.ts",
      "```ts",
      "1. ignored inside code fence",
      "```",
    ].join("\n");

    const items = extractRequirementsChecklist(prompt);
    expect(items.map((i) => i.id)).toEqual(["R1", "R2", "R3"]);
    expect(items[0]?.text).toContain("unified-chat.ts");
    expect(formatChecklistSystemPrompt(items)).toContain("<requirements_checklist>");
  });

  it("splits semicolon/clause prompts and keeps single-ask prompts concise", () => {
    const single = extractRequirementsChecklist("Fix the typo in README.md");
    expect(single).toHaveLength(1);
    expect(formatChecklistSystemPrompt(single)).toBe("");

    const multi = extractRequirementsChecklist(
      "Add catchUpRate to speech-pace.js; wire Keep up with text in live-speech.js; run speech-pace tests",
    );
    expect(multi).toHaveLength(3);
  });

  it("validates finish_turn against real modifiedPaths and passed guardLedger commands", () => {
    const checklist = extractRequirementsChecklist(
      "1. Edit src/foo.ts\n2. Add tests in src/foo.test.ts",
    );
    const modifiedPaths = new Set(["src/foo.ts"]);
    const guardLedger = [
      {
        seq: 1,
        kind: "write" as const,
        name: "edit_file",
        path: "src/foo.ts",
        ok: true,
        output: "ok",
      },
      {
        seq: 2,
        kind: "command" as const,
        name: "propose_command",
        command: "pnpm vitest run src/foo.test.ts",
        ok: false,
        output: "1 failed",
      },
    ];

    // Rejects missing R2, hallucinated file path, and failed verification command
    const bad = validateFinishTurn(
      {
        summary: "All done",
        items: [
          {
            id: "R1",
            status: "met",
            filesChanged: ["src/foo.ts", "src/never-touched.ts"],
            verificationCmd: "pnpm vitest run",
          },
        ],
      },
      { checklist, modifiedPaths, guardLedger, requireAllMet: true },
    );
    expect(bad.ok).toBe(false);
    expect(bad.violations.some((v) => v.includes("Missing requirement R2"))).toBe(true);
    expect(bad.violations.some((v) => v.includes("never-touched.ts"))).toBe(true);
    expect(bad.violations.some((v) => v.includes("pnpm vitest run"))).toBe(true);

    // Accepts once both files are modified and test passes
    modifiedPaths.add("src/foo.test.ts");
    guardLedger.push({
      seq: 3,
      kind: "command",
      name: "propose_command",
      command: "pnpm vitest run src/foo.test.ts",
      ok: true,
      output: "2 passed",
    });

    const good = validateFinishTurn(
      {
        summary: "Both R1 and R2 shipped and verified",
        items: [
          {
            id: "R1",
            status: "met",
            filesChanged: ["src/foo.ts"],
            verificationCmd: "pnpm vitest run",
          },
          {
            id: "R2",
            status: "met",
            filesChanged: ["src/foo.test.ts"],
            verificationCmd: "pnpm vitest run",
          },
        ],
      },
      { checklist, modifiedPaths, guardLedger, requireAllMet: true },
    );
    expect(good.ok).toBe(true);
    expect(good.updatedChecklist.every((r) => r.status === "met")).toBe(true);
  });

  it("includes finish_turn in the core coding scoped toolset", () => {
    const scoped = selectScopedTools(POOL_TOOLS, { prompt: "Implement feature X" });
    expect(scoped.some((t) => t.function.name === "finish_turn")).toBe(true);
  });
});
