import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { detectFastVerifyCommand } from "./pool-verify.js";

const dirs: string[] = [];

function repoWithTypecheck(typecheck: string): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-verify-"));
  dirs.push(dir);
  writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts: { typecheck } }));
  return dir;
}

afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("detectFastVerifyCommand never emits build output", () => {
  it("does not pick a typecheck script that writes into dist (tsc -b)", () => {
    const cmd = detectFastVerifyCommand(["src/a.ts"], repoWithTypecheck("tsc -b"));
    expect(cmd).not.toBe("pnpm typecheck");
    expect(cmd === null || /--noEmit/.test(cmd)).toBe(true);
  });

  it("keeps pnpm typecheck when the script does not emit", () => {
    expect(detectFastVerifyCommand(["src/a.ts"], repoWithTypecheck("tsc --noEmit"))).toBe(
      "pnpm typecheck",
    );
  });

  it("uses npm run typecheck for npm lockfile repos instead of assuming pnpm (ECC-06)", () => {
    const dir = repoWithTypecheck("tsc --noEmit");
    writeFileSync(join(dir, "package-lock.json"), "{}");
    expect(detectFastVerifyCommand(["src/a.ts"], dir)).toBe("npm run typecheck");
  });
});
