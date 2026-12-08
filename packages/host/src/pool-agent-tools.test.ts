import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { editLockedFileEdits, grepLockedFiles } from "./pool-agent-tools.js";
import { fileWindow } from "./pool-tools.js";

describe("pool-agent-tools parity upgrades", () => {
  it("supports extended regex in grepLockedFiles and atomic multi-hunk edits with JS syntax check", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-tools-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    fs.writeFileSync(
      path.join(dir, "app.js"),
      "const alpha = 1;\nconst beta = 2;\nexport { alpha, beta };\n",
      "utf8",
    );

    const hits = await grepLockedFiles("alpha|beta", ".", dir);
    expect(hits).toContain("alpha");
    expect(hits).toContain("beta");

    const okEdit = await editLockedFileEdits(
      "app.js",
      [
        { target: "const alpha = 1;", replacement: "const alpha = 10;" },
        { target: "const beta = 2;", replacement: "const beta = 20;" },
      ],
      dir,
    );
    expect(okEdit).toContain("Edited app.js (2 replacements).");
    expect(okEdit).not.toContain("Syntax check failed");

    const badJs = await editLockedFileEdits(
      "app.js",
      [{ target: "const alpha = 10;", replacement: "const alpha = (;" }],
      dir,
    );
    expect(badJs).toContain("Syntax check failed");
  });

  it("allows fileWindow up to 800 lines", () => {
    const text = Array.from({ length: 700 }, (_, i) => `line ${i + 1}`).join("\n");
    const out = fileWindow(text, "1", "800");
    expect(out).toContain("700 lines, showing 1-700");
  });
});
