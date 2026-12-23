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

  it("splits multi-sentence multi-paragraph prose prompts into distinct R1..Rn items", () => {
    const prompt = [
      "Only allow one instance of Aetherfeed. When starring an article, make sure the star is bright yellow and high contrast. Subscriptions and articles do not seem to be syncing between desktop and Android. Articles should have image previews at the main feed.",
      "",
      'The podcast player does not have the skip forward and backwards 30s or 10s. It is also missing variable speed playback that other players have. It is missing the "album art" that normally comes with the podcast.',
    ].join("\n");
    const items = extractRequirementsChecklist(prompt);
    expect(items.length).toBe(7);
    expect(items[0]?.text).toContain("one instance");
    expect(items[6]?.text).toContain("album art");
    expect(formatChecklistSystemPrompt(items)).toContain("R7");
  });

  it("ignores cd /d preamble when matching verificationCmd against guardLedger", () => {
    const checklist = extractRequirementsChecklist("1. Build APK\n2. Check LAN meta");
    const guardLedger = [
      {
        seq: 1,
        kind: "command" as const,
        name: "propose_command",
        command: "cd /d examples\\android && gradlew.bat --version",
        ok: true,
        output: "Gradle 9.9.4",
      },
    ];
    const res = validateFinishTurn(
      {
        summary: "Done",
        items: [
          {
            id: "R1",
            status: "met",
            verificationCmd: "cd /d examples\\android && gradlew.bat :app:assembleDebug",
          },
          {
            id: "R2",
            status: "met",
            verificationCmd: "curl http://127.0.0.1:8788/v1/meta",
          },
        ],
      },
      { checklist, modifiedPaths: new Set(), guardLedger, requireAllMet: true },
    );
    expect(res.ok).toBe(false);
    expect(res.violations.some((v) => v.includes(":app:assembleDebug"))).toBe(true);
    expect(res.violations.some((v) => v.includes("/v1/meta"))).toBe(true);
  });

  it("splits short comma-separated verb lists like 'commit, push, release' (T29)", () => {
    const items = extractRequirementsChecklist("commit, push, release");
    expect(items.map((i) => i.text)).toEqual(["commit", "push", "release"]);
    expect(formatChecklistSystemPrompt(items)).toContain("R3: release");

    const notAList = extractRequirementsChecklist("Fix alpha, beta, and gamma in foo.ts");
    expect(notAList).toHaveLength(1);
  });

  it("accepts chained verificationCmd when every sub-command passed individually (T28)", () => {
    const checklist = extractRequirementsChecklist("1. Verify web and rust");
    const guardLedger = [
      {
        seq: 1,
        kind: "command" as const,
        name: "propose_command",
        command: "npm run build",
        ok: true,
        output: "ok",
      },
      {
        seq: 2,
        kind: "command" as const,
        name: "propose_command",
        command: "npm test",
        ok: true,
        output: "200 passed",
      },
      {
        seq: 3,
        kind: "command" as const,
        name: "propose_command",
        command: "cargo test --lib",
        ok: true,
        output: "8 passed",
      },
    ];
    const res = validateFinishTurn(
      {
        summary: "All checks passed",
        items: [
          {
            id: "R1",
            status: "met",
            verificationCmd: "npm run build && npm test && cargo test --lib",
          },
        ],
      },
      { checklist, modifiedPaths: new Set(), guardLedger, requireAllMet: true },
    );
    expect(res.ok).toBe(true);
  });

  it("rejects claiming release met without verifying tag, release, PR, or CI state (T30)", () => {
    const checklist = extractRequirementsChecklist("commit, push, release");
    const guardLedger = [
      {
        seq: 1,
        kind: "command" as const,
        name: "propose_command",
        command: "git commit -m feat",
        ok: true,
        output: "ok",
      },
      {
        seq: 2,
        kind: "command" as const,
        name: "propose_command",
        command: "git push origin main",
        ok: true,
        output: "ok",
      },
      {
        seq: 3,
        kind: "command" as const,
        name: "propose_command",
        command: "git log --oneline -1",
        ok: true,
        output: "ce7247b",
      },
    ];
    const bad = validateFinishTurn(
      {
        summary: "Release complete via GitHub Actions",
        items: [
          { id: "R1", status: "met", verificationCmd: "git commit -m feat" },
          { id: "R2", status: "met", verificationCmd: "git push origin main" },
          { id: "R3", status: "met", verificationCmd: "git log --oneline -1" },
        ],
      },
      { checklist, modifiedPaths: new Set(), guardLedger, requireAllMet: true },
    );
    expect(bad.ok).toBe(false);
    expect(bad.violations.some((v) => v.includes("R3") && v.includes("release"))).toBe(true);

    // Deferring with a concrete blocker is allowed
    const deferred = validateFinishTurn(
      {
        summary: "Committed and pushed; release PR #85 blocked",
        items: [
          { id: "R1", status: "met", verificationCmd: "git commit -m feat" },
          { id: "R2", status: "met", verificationCmd: "git push origin main" },
          {
            id: "R3",
            status: "deferred",
            note: "PR #85 blocked on action_required and Fuzz CI failed",
          },
        ],
      },
      { checklist, modifiedPaths: new Set(), guardLedger, requireAllMet: true },
    );
    expect(deferred.ok).toBe(true);

    // Verifying with `gh release view` / `git tag` satisfies R3
    guardLedger.push({
      seq: 4,
      kind: "command",
      name: "propose_command",
      command: "gh release view v1.15.0",
      ok: true,
      output: "v1.15.0",
    });
    const good = validateFinishTurn(
      {
        summary: "Committed, pushed, released",
        items: [
          { id: "R1", status: "met", verificationCmd: "git commit -m feat" },
          { id: "R2", status: "met", verificationCmd: "git push origin main" },
          { id: "R3", status: "met", verificationCmd: "gh release view v1.15.0" },
        ],
      },
      { checklist, modifiedPaths: new Set(), guardLedger, requireAllMet: true },
    );
    expect(good.ok).toBe(true);
  });
});
