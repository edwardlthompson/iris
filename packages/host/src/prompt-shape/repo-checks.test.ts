import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { repoVerifyCommands } from "./repo-checks.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "prompt-shape-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("repoVerifyCommands", () => {
  it("reads the check scripts from the repo's package.json", () => {
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ scripts: { lint: "eslint .", test: "vitest run" } }),
    );
    writeFileSync(join(dir, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
    expect(repoVerifyCommands(dir)).toEqual(["pnpm lint", "pnpm test"]);
  });

  it("is empty for a folder with no package.json, or an unreadable one", () => {
    expect(repoVerifyCommands(dir)).toEqual([]);
    writeFileSync(join(dir, "package.json"), "{ not json");
    expect(repoVerifyCommands(dir)).toEqual([]);
  });
});
