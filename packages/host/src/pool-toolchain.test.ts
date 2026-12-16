import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProjectToolchainCard } from "./pool-toolchain.js";

describe("pool-toolchain (#62)", () => {
  it("builds a compact toolchain card from package.json and pyproject.toml", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-tc-"));
    try {
      writeFileSync(
        join(dir, "package.json"),
        JSON.stringify({
          packageManager: "pnpm@12.0.0",
          scripts: { test: "vitest run", typecheck: "tsc -b", build: "tsup" },
        }),
        "utf8",
      );
      writeFileSync(join(dir, "pyproject.toml"), "[project]\nname='x'\n", "utf8");
      const card = buildProjectToolchainCard(dir);
      expect(card).toContain("[Project Toolchain Card]");
      expect(card).toContain("Node/TS, Python");
      expect(card).toContain("test: pnpm test");
      expect(card).toContain("typecheck: pnpm typecheck");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
