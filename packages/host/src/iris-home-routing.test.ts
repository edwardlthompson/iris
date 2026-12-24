import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { irisHome } from "./iris-home.js";

// Rule R-05 (docs/IRIS_RULES.md): every ~/.iris path resolves through irisHome(), which honors IRIS_HOME. Test runs
// then stay in their own folder and never write the owner's real cost ledger, device list or stream history.

const SRC = fileURLToPath(new URL(".", import.meta.url));
const HARDCODED = /homedir\(\)\s*,\s*["']\.iris["']/;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      out.push(...sourceFiles(full));
    } else if (
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".d.ts")
    ) {
      out.push(full);
    }
  }
  return out;
}

const savedHome = process.env.IRIS_HOME;
afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
});

describe("~/.iris paths honor IRIS_HOME", () => {
  it("irisHome() returns IRIS_HOME when it is set", () => {
    process.env.IRIS_HOME = "/scratch/iris-test-home";
    expect(irisHome()).toBe("/scratch/iris-test-home");
  });

  it("no host module builds a ~/.iris path without going through irisHome()", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const name = relative(SRC, file);
      if (name === "iris-home.ts") continue;
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .forEach((line, index) => {
          if (HARDCODED.test(line) && !/IRIS_HOME|irisHome\(/.test(line)) {
            offenders.push(`${name}:${index + 1}`);
          }
        });
    }
    expect(offenders, "these lines ignore IRIS_HOME").toEqual([]);
  });
});
