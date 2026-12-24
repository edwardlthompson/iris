import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { wantsHelp } from "./cli-args.js";

// Rule R-12 (docs/IRIS_RULES.md): --help prints the usage text and exits before the daemon starts. A help request that
// starts a host would bind the port and write state, and the built CLI did that before the fix.

const CLI_SOURCE = readFileSync(fileURLToPath(new URL("./cli.ts", import.meta.url)), "utf8");

describe("--help exits before the host daemon starts (R-12)", () => {
  it("checks for help at module level, before main() is called, and exits in that branch", () => {
    const helpAt = CLI_SOURCE.indexOf("if (wantsHelp(process.argv.slice(2)))");
    const daemonAt = CLI_SOURCE.indexOf("main().catch(");

    expect(helpAt).toBeGreaterThan(-1);
    expect(daemonAt).toBeGreaterThan(helpAt);
    expect(CLI_SOURCE.slice(helpAt, daemonAt)).toMatch(/process\.exit\(0\)/);
  });

  it("recognises --help, and does not treat a bare start as help", () => {
    expect(wantsHelp(["--help"])).toBe(true);
    expect(wantsHelp([])).toBe(false);
  });
});
