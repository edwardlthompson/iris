import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { semanticCodeSearch } from "./pool-semantic.js";

describe("semantic code search ranking (A-010)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-semantic-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Writes the files and stages them, so `git ls-files` lists them the way the search reads a repo. */
  function repo(files: Record<string, string>): void {
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(join(dir, dirname(rel)), { recursive: true });
      writeFileSync(join(dir, rel), text, "utf8");
    }
    execFileSync("git", ["add", "."], { cwd: dir, windowsHide: true });
  }

  it("ranks a file with both query words above a long file that repeats one of them", async () => {
    repo({
      "src/heavy.ts":
        Array.from({ length: 60 }, () => "const config = readConfig();").join("\n") + "\n",
      "src/both.ts": "// config loader\nexport const cfg = 1;\n",
      "src/loader-only.ts": "export const loader = 1;\n",
    });
    const out = await semanticCodeSearch("config loader", dir);
    expect(out.split("\n")[0]?.startsWith("src/both.ts")).toBe(true);
  });

  it("still finds a camelCase identifier from its plain words", async () => {
    repo({ "src/billing.ts": "export function checkVeniceBalance() { return 42; }\n" });
    const out = await semanticCodeSearch("venice balance", dir);
    expect(out).toContain("src/billing.ts");
  });

  it("ranks a file whose path names the query word above a file that only mentions it", async () => {
    repo({
      "src/invoice.ts": "export const total = 1;\n",
      "src/other.ts": "// invoice total\nexport const x = 1;\n",
    });
    const out = await semanticCodeSearch("invoice", dir);
    expect(out.split("\n")[0]?.startsWith("src/invoice.ts")).toBe(true);
  });

  it("reports no matches when no file has a query word", async () => {
    repo({ "src/app.ts": "export const a = 1;\n" });
    expect(await semanticCodeSearch("zebra quartz", dir)).toBe("(no semantic matches found)");
  });

  it("asks for a descriptive term when the query has only short words", async () => {
    repo({ "src/app.ts": "export const a = 1;\n" });
    expect(await semanticCodeSearch("is it", dir)).toBe(
      "Rejected: query needs at least one descriptive term.",
    );
  });
});
