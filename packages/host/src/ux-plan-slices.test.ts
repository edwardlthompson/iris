import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { codexSpec } from "./codex-leg.js";
import { computeSavingsStreak, runCostReplay } from "./cost-replay.js";
import { isAllowedDevPort, sanitizePreviewPath } from "./dev-preview.js";
import { BUILTIN_SLASH_ALIASES, translateSlashHabit } from "./slash-translator.js";
import { applyWorkspaceImport, scanWorkspaceImport } from "./workspace-import.js";

describe("Codex CLI leg & slash translator (P4)", () => {
  it("maps Codex approval levels to suggest and full-auto", () => {
    const spec = codexSpec("codex");
    expect(spec.id).toBe("codex");
    expect(spec.args).toEqual(["acp"]);
    expect(spec.modeFor("ask")).toBe("suggest");
    expect(spec.modeFor("ultra")).toBe("suggest");
    expect(spec.modeFor("auto")).toBe("full-auto");
  });

  it("translates /compact, /review, /model, /clear, /diff, and /import", () => {
    expect(BUILTIN_SLASH_ALIASES.length).toBeGreaterThanOrEqual(6);
    expect(translateSlashHabit("/compact notes")).toEqual({
      kind: "rewrite",
      from: "compact",
      to: "/save-state notes",
      note: "Translated /compact → /save-state checkpoint",
    });
    expect(translateSlashHabit("/review")?.kind).toBe("mode");
    expect(translateSlashHabit("/model sonnet")).toEqual({
      kind: "ui",
      from: "model",
      action: "model_sheet",
      arg: "sonnet",
      note: 'Select model matching "sonnet"',
    });
    expect(translateSlashHabit("/clear")?.kind).toBe("ui");
    expect(translateSlashHabit("plain message")).toBeNull();
  });
});

describe("Workspace & credential importer (P2)", () => {
  it("scans rule files and MCP server names without exposing secret values", async () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-import-"));
    const home = mkdtempSync(join(tmpdir(), "iris-home-"));
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = home;
    try {
      writeFileSync(join(repo, "AGENTS.md"), "# Rules\nLine 2\n", "utf8");
      writeFileSync(join(repo, "CLAUDE.md"), "# Claude\n", "utf8");
      mkdirSync(join(repo, ".cursor", "rules"), { recursive: true });
      writeFileSync(join(repo, ".cursor", "rules", "ux.mdc"), "rule", "utf8");
      writeFileSync(
        join(repo, ".mcp.json"),
        JSON.stringify({ mcpServers: { depsonar: { env: { TOKEN: "redacted" } } } }),
        "utf8",
      );
      const scan = await scanWorkspaceImport(repo, { probeClis: false });
      expect(scan.rules.map((r) => r.path)).toEqual([
        "AGENTS.md",
        "CLAUDE.md",
        ".cursor/rules/ux.mdc",
      ]);
      expect(scan.mcpServers).toEqual(["depsonar"]);
      expect(JSON.stringify(scan)).not.toContain("redacted");

      const applied = await applyWorkspaceImport(repo, { probeClis: false });
      expect(applied.ok).toBe(true);
      expect(applied.summary).toContain("AGENTS.md");
      expect(applied.summary).toContain("depsonar");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
    }
  });
});

describe("Cost replay & savings streak (P6)", () => {
  it("counts consecutive days and replays chat history", () => {
    const day = 86_400_000;
    const now = day * 100 + 10_000;
    expect(computeSavingsStreak([now - 2 * day, now - day, now], now)).toBe(3);
    expect(computeSavingsStreak([now - 5 * day], now)).toBe(0);

    const home = mkdtempSync(join(tmpdir(), "iris-replay-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = home;
    try {
      writeFileSync(
        join(home, "chat-log.jsonl"),
        `${JSON.stringify({ role: "assistant", text: "Fixed the test suite.", effort: "savings" })}\n`,
        "utf8",
      );
      const report = runCostReplay();
      expect(report.turns).toBe(1);
      expect(report.savedUsd).toBeGreaterThan(0);
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
    }
  });
});

describe("Live localhost preview guardrails (P8)", () => {
  it("allows only loopback dev ports and sanitizes paths", () => {
    expect(isAllowedDevPort(5173)).toBe(true);
    expect(isAllowedDevPort(22)).toBe(false);
    expect(sanitizePreviewPath("/dashboard?tab=1")).toBe("/dashboard?tab=1");
    expect(sanitizePreviewPath("//evil.example")).toBe("/");
    expect(sanitizePreviewPath("/../etc/passwd")).toBe("/");
  });
});
