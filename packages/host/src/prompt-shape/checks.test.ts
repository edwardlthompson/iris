import { describe, expect, it } from "vitest";
import { verifyCommandsFrom } from "./checks.js";

describe("verifyCommandsFrom", () => {
  it("lists the check scripts the package defines, run by its package manager", () => {
    const pkg = { scripts: { lint: "eslint .", test: "vitest run", build: "tsup" } };
    expect(verifyCommandsFrom(pkg, ["pnpm-lock.yaml"])).toEqual(["pnpm lint", "pnpm test"]);
  });

  it("keeps typecheck, lint, test order", () => {
    const pkg = { scripts: { test: "vitest run", typecheck: "tsc -b", lint: "eslint ." } };
    expect(verifyCommandsFrom(pkg, ["pnpm-lock.yaml"])).toEqual([
      "pnpm typecheck",
      "pnpm lint",
      "pnpm test",
    ]);
  });

  it("uses yarn with yarn.lock and npm run otherwise", () => {
    expect(verifyCommandsFrom({ scripts: { test: "x" } }, ["yarn.lock"])).toEqual(["yarn test"]);
    expect(verifyCommandsFrom({ scripts: { typecheck: "tsc" } }, [])).toEqual([
      "npm run typecheck",
    ]);
  });

  it("is empty with no package or no check scripts", () => {
    expect(verifyCommandsFrom(null, [])).toEqual([]);
    expect(verifyCommandsFrom({ scripts: { build: "tsup" } }, ["pnpm-lock.yaml"])).toEqual([]);
  });
});
