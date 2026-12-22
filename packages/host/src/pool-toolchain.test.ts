import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProjectToolchainCard } from "./pool-toolchain.js";
import { detectFastVerifyCommand } from "./pool-verify.js";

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

  it("detects Gradle/Android and Compose monorepo modules and fast Kotlin verify command", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-gradle-"));
    try {
      mkdirSync(join(dir, "examples/android/app/src/main/java"), { recursive: true });
      mkdirSync(join(dir, "examples/desktop/compose/composeApp"), { recursive: true });
      writeFileSync(join(dir, "examples/android/gradlew.bat"), "@echo off\n", "utf8");
      writeFileSync(join(dir, "examples/android/gradlew"), "#!/bin/sh\n", "utf8");
      writeFileSync(join(dir, "examples/android/app/build.gradle.kts"), "", "utf8");
      writeFileSync(join(dir, "examples/desktop/compose/gradlew.bat"), "@echo off\n", "utf8");
      writeFileSync(join(dir, "examples/desktop/compose/gradlew"), "#!/bin/sh\n", "utf8");
      writeFileSync(join(dir, "examples/desktop/compose/composeApp/build.gradle.kts"), "", "utf8");

      const card = buildProjectToolchainCard(dir);
      expect(card).toContain("Android/Gradle");
      expect(card).toContain("Compose/Gradle");
      expect(card).toContain(":app:compileDebugKotlin");
      expect(card).toContain(":composeApp:compileKotlin");

      const cmd = detectFastVerifyCommand(
        ["examples/android/app/src/main/java/Main.kt"],
        dir,
      );
      expect(cmd).toContain(":app:compileDebugKotlin");
      expect(cmd).not.toContain("./gradlew.bat");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
