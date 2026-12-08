import { describe, expect, it } from "vitest";
import { diffReviewHtml } from "../www/diff-sheet.js";
import { hunkCardHtml } from "../www/diff-deck-model.js";
import { importSheetHtml } from "../www/import-sheet.js";
import { filterHistoryBySource, historySheetHtml, threadSource } from "../www/history-handoff.js";
import { resolveClientSlash } from "../www/slash-preview.js";
import {
  extractFailureSummary,
  failureCardHtml,
  loadRepoChips,
  removeRepoChip,
  saveRepoChip,
} from "../www/quick-chips.js";
import { budgetSheetHtml } from "../www/costs-sheet.js";
import { briefingCardHtml, shouldAlertTurnEvent } from "../www/briefing-card.js";
import { previewToolbarHtml } from "../www/preview-ui.js";
import {
  loadRepoPreset,
  repoSwitcherHtml,
  saveRepoPreset,
  toggleFavoriteRepo,
} from "../www/repo-switcher.js";

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe("P1–P8 phone UX & UI elements", () => {
  it("P1: renders checkpoint time-travel rows and hunk comment action", () => {
    const html = diffReviewHtml({
      files: [{ status: "M", path: "src/a.ts", added: 4, removed: 1 }],
      totalAdded: 4,
      totalRemoved: 1,
      checkpoints: [{ id: "cp1234", label: "Before refactor", at: 1_700_000_000_000 }],
    });
    expect(html).toContain("Checkpoint time-travel");
    expect(html).toContain('data-rewind-cp="cp1234"');
    const card = hunkCardHtml(
      { id: "h1", path: "src/a.ts", added: 1, removed: 0, lines: ["+ok"] },
      1,
      1,
    );
    expect(card).toContain("data-comment");
  });

  it("P2: renders Workspace & CLI importer status, rules, and MCP servers", () => {
    const html = importSheetHtml({
      clis: [{ id: "claude", label: "Claude Code", ready: true, detail: "Ready" }],
      rules: [{ path: "AGENTS.md", lines: 120 }],
      mcpServers: ["depsonar"],
    });
    expect(html).toContain("Claude Code");
    expect(html).toContain("AGENTS.md");
    expect(html).toContain("depsonar");
    expect(html).toContain("data-import-sync");
  });

  it("P3: classifies and filters local sessions with Continue handoff tags", () => {
    const convs = [
      { id: "unified", title: "Unified", project: "" },
      { id: "claude:abc", title: "Fix router", project: "Iris" },
      { id: "ag:xyz", title: "Antigravity: UI", project: "Iris" },
      { id: "codex:sess1", title: "Codex · sess1", project: "Codex" },
    ];
    expect(threadSource(convs[1])).toBe("claude");
    expect(threadSource(convs[2])).toBe("antigravity");
    expect(threadSource(convs[3])).toBe("codex");
    expect(filterHistoryBySource(convs, "codex").map((c) => c.id)).toEqual([
      "unified",
      "codex:sess1",
    ]);
    const html = historySheetHtml(convs, "unified", { repo: "Iris", filter: "claude" });
    expect(html).toContain("Continue →");
    expect(html).toContain('data-hist-filter="claude"');
  });

  it("P4: resolves client-side muscle-memory slash habits", () => {
    expect(resolveClientSlash("/clear")?.action).toBe("new_chat");
    expect(resolveClientSlash("/diff")?.action).toBe("diff_review");
    expect(resolveClientSlash("/import")?.action).toBe("import_sheet");
    expect(resolveClientSlash("/model opus")?.arg).toBe("opus");
    expect(resolveClientSlash("hello")).toBeNull();
  });

  it("P5: pins per-repo quick chips and renders test/CI failure fix cards", () => {
    const store = memStorage();
    const afterSave = saveRepoChip("Iris", " Lint ", "pnpm lint", store);
    const custom = afterSave.find((c) => c.prompt === "pnpm lint")!;
    expect(custom.label).toBe("Lint");
    const afterRm = removeRepoChip("Iris", custom.id, store);
    expect(afterRm.some((c) => c.prompt === "pnpm lint")).toBe(false);
    expect(loadRepoChips("Iris", store).length).toBeGreaterThanOrEqual(4);

    const fail = extractFailureSummary(
      "RUN v5\n FAIL src/app.test.ts > breaks\nAssertionError: expected 1 to be 2",
    );
    expect(fail?.headline).toContain("FAIL src/app.test.ts");
    expect(failureCardHtml(fail)).toContain("data-fix-failure=");
  });

  it("P6: renders savings streak badge, progress meter, and transcript cost replay", () => {
    const html = budgetSheetHtml(
      { spentUsd: 5, pctUsed: 20, savedUsd30d: 14.5, turns30d: 18 },
      { turns: 18, maxUsd: 19.5, ladderUsd: 5, savedUsd: 14.5, savedPct: 74, streakDays: 4 },
    );
    expect(html).toContain("4d savings streak");
    expect(html).toContain("Transcript replay");
    expect(html).toContain("74%");
  });

  it("P7: renders Morning Briefing card and suppresses mid-turn alert noise", () => {
    expect(shouldAlertTurnEvent("agent_events")).toBe(false);
    expect(shouldAlertTurnEvent("tool_approval")).toBe(true);
    expect(shouldAlertTurnEvent("turn_complete", { quietActive: true })).toBe(false);
    expect(shouldAlertTurnEvent("turn_complete", { quietActive: false })).toBe(true);

    const html = briefingCardHtml({
      repo: "Iris",
      digestCount: 2,
      checkpointsCount: 3,
      savedUsd30d: 9.2,
      turns30d: 12,
      streakDays: 3,
    });
    expect(html).toContain("Briefing · Iris");
    expect(html).toContain("Open digest (2)");
    expect(html).toContain("Review diff");
  });

  it("P8: renders localhost preview port pills and repo favorites + active run badges", () => {
    const prev = previewToolbarHtml([{ port: 5173, live: true }], 5173, "/app");
    expect(prev).toContain(":5173");
    expect(prev).toContain('value="/app"');

    const store = memStorage();
    toggleFavoriteRepo("/repos/zeta", store);
    saveRepoPreset("/repos/zeta", "performance", store);
    expect(loadRepoPreset("/repos/zeta", store)).toBe("performance");

    const repoHtml = repoSwitcherHtml(
      [
        { name: "alpha", path: "/repos/alpha", branch: "main", cloned: true, busy: false },
        { name: "zeta", path: "/repos/zeta", branch: "feat", cloned: true, busy: true },
      ],
      "/repos/zeta",
      { storage: store },
    );
    expect(repoHtml.indexOf("zeta")).toBeLessThan(repoHtml.indexOf("alpha"));
    expect(repoHtml).toContain("● Running");
    expect(repoHtml).toContain("Preset: performance");
  });
});
