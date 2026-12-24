import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { exportReplyArtifact } from "./artifact-export.js";
import { exportFileName, exportStamp, uniqueExportName } from "./export-names.js";

const AT = new Date(2026, 11, 24, 8, 45, 30);

describe("host export names use the same format as the phone", () => {
  it("stamps the local date and time before the extension", () => {
    expect(exportStamp(AT)).toBe("2026-12-24_08-45-30");
    expect(exportFileName("iris-export.pdf", AT)).toBe("iris-export-2026-12-24_08-45-30.pdf");
  });

  it("keeps the bot and skill file types at the end", () => {
    expect(exportFileName("research-bot.iris-bot.json", AT)).toBe(
      "research-bot-2026-12-24_08-45-30.iris-bot.json",
    );
  });

  it("leaves a name that already carries the stamp alone", () => {
    const once = exportFileName("a.csv", AT);
    expect(exportFileName(once, new Date(2030, 0, 1))).toBe(once);
  });
});

describe("uniqueExportName", () => {
  it("returns the name when nothing is in the way", () => {
    expect(uniqueExportName("a.pdf", () => false)).toBe("a.pdf");
  });

  it("counts past taken names and never overwrites", () => {
    const taken = new Set(["a.pdf", "a-2.pdf"]);
    expect(uniqueExportName("a.pdf", (n) => taken.has(n))).toBe("a-3.pdf");
  });

  it("handles a name with no extension", () => {
    const taken = new Set(["notes"]);
    expect(uniqueExportName("notes", (n) => taken.has(n))).toBe("notes-2");
  });
});

describe("exportReplyArtifact writes each export under its own stamped name", () => {
  it("names the file with the stamp and keeps the earlier export when a later one has the same title", async () => {
    const home = mkdtempSync(join(tmpdir(), "iris-export-names-"));
    const previous = process.env.IRIS_HOME;
    process.env.IRIS_HOME = home;
    try {
      const csv = (cell: string) => ({
        format: "csv" as const,
        title: "Report",
        content: `| A |\n| - |\n| ${cell} |\n`,
      });
      const first = await exportReplyArtifact(csv("1"));
      const second = await exportReplyArtifact(csv("2"));
      expect(first.fileName).toMatch(/^Report-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.csv$/);
      expect(second.fileName).not.toBe(first.fileName);
      expect(readFileSync(join(home, "exports", first.fileName), "utf8")).toContain('"1"');
      expect(readFileSync(join(home, "exports", second.fileName), "utf8")).toContain('"2"');
      expect(existsSync(join(home, "exports", first.fileName))).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = previous;
      rmSync(home, { recursive: true, force: true });
    }
  });
});
