import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { distillPlaybookLesson } from "./pool-playbook.js";
import { inspectEndOfTurnDiff } from "./pool-sanity.js";
import { semanticCodeSearch } from "./pool-semantic.js";
import { pickSidecarModel } from "./pool-sidecar.js";
import { findReferencesInRepo } from "./pool-symbols.js";
import { recordHarnessScore } from "./self-bench.js";
import { captureTurnSnapshot, revertTurnSnapshot } from "./turn-snapshot.js";

describe("iris agent parity 1-8", () => {
  it("finds definitions and references while skipping comment lines", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-sym-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    fs.writeFileSync(
      path.join(dir, "math.ts"),
      "// computeSum adds two numbers\nexport function computeSum(a: number, b: number) { return a + b; }\nconst x = computeSum(1, 2);\n",
      "utf8",
    );
    const res = await findReferencesInRepo("computeSum", ".", dir);
    expect(res).toContain("Definitions (1):");
    expect(res).toContain("References (1):");
    expect(res).not.toContain("adds two numbers");
  });

  it("captures and reverts a pre-turn git snapshot", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-snap-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    execFileSync("git", ["config", "user.email", "test@iris.local"], {
      cwd: dir,
      windowsHide: true,
    });
    execFileSync("git", ["config", "user.name", "Iris Test"], { cwd: dir, windowsHide: true });
    const f = path.join(dir, "index.ts");
    fs.writeFileSync(f, "export const v = 1;\n", "utf8");
    execFileSync("git", ["add", "index.ts"], { cwd: dir, windowsHide: true });
    execFileSync("git", ["commit", "-m", "init"], { cwd: dir, windowsHide: true });

    const snap = await captureTurnSnapshot(dir);
    expect(snap).not.toBeNull();
    fs.writeFileSync(f, "export const v = 999;\n", "utf8");
    const rev = await revertTurnSnapshot(snap!.id);
    expect(rev.ok).toBe(true);
    expect(fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n")).toBe("export const v = 1;\n");
  });

  it("picks fast/savings sidecar model and records self-bench scores", () => {
    const sidecar = pickSidecarModel(
      [
        { id: "venice/claude-opus-5-5", tier: "max", ready: true },
        { id: "venice/gemini-3-8-flash", tier: "savings", ready: true },
      ],
      "venice/claude-opus-5-5",
    );
    expect(sidecar).toBe("venice/gemini-3-8-flash");

    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "iris-bench-")), "bench.json");
    const s1 = recordHarnessScore("pool:venice/qwen3-5", true, 4, 0.12, file);
    const s2 = recordHarnessScore("pool:venice/qwen3-5", false, 8, 0.24, file);
    expect(s1.runs).toBe(1);
    expect(s2.passRate).toBe(0.5);
    expect(s2.avgSteps).toBe(6);
  });

  it("inspects diff for conflict markers/console.log, distills playbook, and runs semantic search", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-sem-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    execFileSync("git", ["config", "user.email", "test@iris.local"], {
      cwd: dir,
      windowsHide: true,
    });
    execFileSync("git", ["config", "user.name", "Iris Test"], { cwd: dir, windowsHide: true });
    const f = path.join(dir, "billing.ts");
    fs.writeFileSync(f, "export function checkVeniceBalance() { return 42; }\n", "utf8");
    execFileSync("git", ["add", "billing.ts"], { cwd: dir, windowsHide: true });
    execFileSync("git", ["commit", "-m", "init"], { cwd: dir, windowsHide: true });

    const sem = await semanticCodeSearch("where is venice balance checked", dir);
    expect(sem).toContain("billing.ts");

    fs.writeFileSync(
      f,
      "export function checkVeniceBalance() {\n  console.log('debug');\n  return 42;\n}\n",
      "utf8",
    );
    const warns = await inspectEndOfTurnDiff(["billing.ts"], dir);
    expect(warns.some((w) => w.includes("console.log"))).toBe(true);

    const lesson = distillPlaybookLesson(
      ["propose_command: pnpm --filter @iris/host test"],
      ["billing.ts"],
      dir,
    );
    expect(lesson).toContain("pnpm --filter @iris/host test");
  });
});
