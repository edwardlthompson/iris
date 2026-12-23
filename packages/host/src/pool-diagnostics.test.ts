import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { prioritizeCompilerErrors, runPostEditDiagnostics } from "./pool-diagnostics.js";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const made: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("post-edit diagnostics (A-018)", () => {
  it("is silent for a valid JavaScript file", async () => {
    const root = tempDir("iris-diag-js-");
    const file = join(root, "ok.js");
    writeFileSync(file, "export const a = 1;\n");
    expect(await runPostEditDiagnostics("ok.js", file, root)).toBe("");
  });

  it("reports a JavaScript syntax error", async () => {
    const root = tempDir("iris-diag-js-bad-");
    const file = join(root, "bad.js");
    writeFileSync(file, "const = ;\n");
    expect(await runPostEditDiagnostics("bad.js", file, root)).toContain("Syntax check failed");
  });

  it("is silent for a valid Python file", async () => {
    const root = tempDir("iris-diag-py-");
    const file = join(root, "ok.py");
    writeFileSync(file, "def add(a, b):\n    return a + b\n");
    expect(await runPostEditDiagnostics("ok.py", file, root)).toBe("");
  });

  it("reports a Python syntax error with its line", async () => {
    const root = tempDir("iris-diag-py-bad-");
    const file = join(root, "bad.py");
    writeFileSync(file, "def add(a, b:\n    return a + b\n");
    const out = await runPostEditDiagnostics("bad.py", file, root);
    expect(out).toContain("Python syntax check failed");
    expect(out).toMatch(/line 1\b/);
  });

  it("reports a TypeScript type error in the edited file", async () => {
    // The fixture sits under the repo's git-ignored out/ folder, so the repo's own tsc runs on it.
    const name = `diag-ts-${process.pid}-${Date.now()}`;
    const dir = join(repoRoot, "out", name);
    mkdirSync(dir, { recursive: true });
    made.push(dir);
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { strict: true, noEmit: true, target: "es2022", module: "es2022" },
        include: ["*.ts"],
      }),
    );
    const file = join(dir, "bad.ts");
    writeFileSync(file, 'export const n: number = "x";\n');
    const out = await runPostEditDiagnostics(`out/${name}/bad.ts`, file, repoRoot);
    expect(out).toContain("TypeScript diagnostics");
    expect(out).toContain("error TS2322");
  }, 60_000);

  it("does not call a TypeScript file clean when no project lists it", async () => {
    // No tsconfig.json under out/ lists this file, so the nearest one is the repo root's, which lists no files.
    const name = `diag-ts-unlisted-${process.pid}-${Date.now()}`;
    const dir = join(repoRoot, "out", name);
    mkdirSync(dir, { recursive: true });
    made.push(dir);
    const file = join(dir, "unlisted.ts");
    writeFileSync(file, "export const first = missingName;\n");
    const out = await runPostEditDiagnostics(`out/${name}/unlisted.ts`, file, repoRoot);
    expect(out).toContain("TypeScript check skipped");
    expect(out).toContain(`out/${name}/unlisted.ts`);
  }, 60_000);

  it("stays silent for a clean TypeScript file that a project lists", async () => {
    const name = `diag-ts-clean-${process.pid}-${Date.now()}`;
    const dir = join(repoRoot, "out", name);
    mkdirSync(dir, { recursive: true });
    made.push(dir);
    // types: [] keeps the repo's @types/node out of this check; its errors are not about this file.
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: "es2022",
          module: "es2022",
          types: [],
        },
        include: ["*.ts"],
      }),
    );
    const file = join(dir, "ok.ts");
    writeFileSync(file, "export const a: number = 1;\n");
    expect(await runPostEditDiagnostics(`out/${name}/ok.ts`, file, repoRoot)).toBe("");
  }, 60_000);

  it("pins compiler error lines ahead of long warnings in cargo/go output", () => {
    const noisy = [
      ...Array.from(
        { length: 12 },
        (_, i) => `src/lib.rs:${i + 1}:1: warning: unused import foo_${i}`,
      ),
      "src/lib.rs:160:21: error[E0223]: ambiguous associated type",
      "  --> src/lib.rs:160:21",
    ].join("\n");
    const clipped = prioritizeCompilerErrors(noisy, 220);
    expect(clipped).toContain("error[E0223]");
    expect(clipped).toContain("src/lib.rs:160:21");
    expect(clipped).not.toContain("unused import foo_0");
  });
});
