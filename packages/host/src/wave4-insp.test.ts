import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hybridRrfSearch } from "./hybrid-search.js";
import { hasLedgerCycle, readyLedgerRows } from "./ledger-rules.js";
import type { LedgerRow } from "./ledger.js";
import { copyWorktreeIncludes, workerStatusOf } from "./ledger-worktree.js";
import { buildBubblewrapInvocation } from "./os-sandbox.js";
import { detectStaleWorkers, evaluateRefineryQueue } from "./refinery-witness.js";
import { buildRepoDigest } from "./repo-digest.js";
import { buildSecuritySweepCommand, RED_TEAM_PROBES } from "./security-sweep.js";
import { activeFactsAt, upsertTemporalFact } from "./temporal-memory.js";

function row(id: string, status: LedgerRow["status"], dependsOn: string[] = []): LedgerRow {
  return {
    id,
    assigneeBotId: "b1",
    brief: "do work",
    allowedToolKinds: ["read"],
    approval: "auto",
    trigger: `t-${id}`,
    tz: "UTC",
    doneWhen: "ok",
    check: "",
    notify: "change",
    interrupt: "badge",
    endsAt: null,
    reviewEvery: null,
    status,
    routineId: null,
    lastRunId: null,
    ownerApproved: false,
    dependsOn,
    createdAt: 1,
  };
}

describe("Wave 4 INSP parity (INSP-16..26)", () => {
  it("INSP-16: copies .worktreeinclude artifacts and resolves worker status", () => {
    const src = mkdtempSync(join(tmpdir(), "iris-wt-src-"));
    const dst = mkdtempSync(join(tmpdir(), "iris-wt-dst-"));
    try {
      writeFileSync(join(src, ".worktreeinclude"), ".env\n../secret\n");
      writeFileSync(join(src, ".env"), "FOO=1\n");
      expect(copyWorktreeIncludes(src, dst)).toEqual([".env"]);
      expect(workerStatusOf({ running: true, awaitingApproval: true })).toBe("waiting");
      expect(workerStatusOf({ running: true })).toBe("busy");
      expect(workerStatusOf({ running: false })).toBe("idle");
    } finally {
      rmSync(src, { recursive: true, force: true });
      rmSync(dst, { recursive: true, force: true });
    }
  });

  it("INSP-17 & INSP-18: gates ledger ready rows, detects cycles, Refinery queue, and Witness stale workers", () => {
    const rows = [row("a", "done"), row("b", "proposed", ["a"]), row("c", "proposed", ["b"])];
    expect(readyLedgerRows(rows).map((r) => r.id)).toEqual(["b"]);
    expect(hasLedgerCycle([row("x", "proposed", ["y"]), row("y", "proposed", ["x"])])).toBe(true);
    const q = evaluateRefineryQueue([
      { rowId: "r1", branch: "b1", checksPassed: true, reviewApproved: true },
      { rowId: "r2", branch: "b2", checksPassed: false, reviewApproved: true },
    ]);
    expect(q.ready.map((r) => r.rowId)).toEqual(["r1"]);
    expect(q.held[0]?.reason).toBe("checks_not_green");
    expect(
      detectStaleWorkers([{ workerId: "w1", rowId: "r1", startedAt: 0, lastHeartbeatAt: 100 }], {
        staleAfterMs: 500,
        now: 1000,
      }).length,
    ).toBe(1);
  });

  it("INSP-22..26: builds bwrap sandbox, security sweep commands, hybrid RRF search, temporal memory, and repo digest", () => {
    expect(buildBubblewrapInvocation("ls", "/repo").args).toContain("--unshare-net");
    expect(buildSecuritySweepCommand("osv-scanner", ".").bin).toBe("osv-scanner");
    expect(RED_TEAM_PROBES.length).toBeGreaterThanOrEqual(4);
    const hits = hybridRrfSearch(
      "vulkan vram",
      [
        { id: "d1", text: "RTX 4090 Vulkan VRAM offload", vec: [1, 0] },
        { id: "d2", text: "Calendar reminder email", vec: [0, 1] },
      ],
      [0.9, 0.1],
    );
    expect(hits[0]?.id).toBe("d1");
    const f1 = upsertTemporalFact([], {
      id: "f1",
      entity: "iris",
      predicate: "default_local",
      value: "qwen",
      validFrom: 100,
    });
    const f2 = upsertTemporalFact(f1, {
      id: "f2",
      entity: "iris",
      predicate: "default_local",
      value: "muse-glimmer",
      validFrom: 200,
    });
    expect(activeFactsAt(f2, 150).map((f) => f.value)).toEqual(["qwen"]);
    expect(activeFactsAt(f2, 250).map((f) => f.value)).toEqual(["muse-glimmer"]);
    const fakeGh = `ghp_${"1234567890abcdefghij"}`;
    const digest = buildRepoDigest([
      { path: ".env", content: "SECRET=1" },
      { path: "src/a.ts", content: `const k = '${fakeGh}';` },
    ]);
    expect(digest.skippedFiles).toBe(1);
    expect(digest.redactedSecrets).toBeGreaterThanOrEqual(1);
    expect(digest.markdown).not.toContain(fakeGh);
  });
});
