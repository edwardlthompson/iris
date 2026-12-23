import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readFilesRefresh } from "./files-refresh.js";

describe("files refresh after an agent turn", () => {
  it("sends the changed files the Changes list shows", async () => {
    const files = [{ name: "src/a.ts", add: "+2", del: "-1" }];
    await expect(readFilesRefresh(async () => files)).resolves.toEqual({
      type: "files_refresh",
      files,
    });
  });

  it("sends an empty list when nothing changed, so the phone clears the list", async () => {
    await expect(readFilesRefresh(async () => [])).resolves.toEqual({
      type: "files_refresh",
      files: [],
    });
  });

  it("sends nothing when the read fails, and does not throw", async () => {
    await expect(
      readFilesRefresh(async () => {
        throw new Error("git missing");
      }),
    ).resolves.toBeNull();
  });
});

describe("every turn end pushes a refresh", () => {
  it("calls pushFilesRefresh right after each turn_complete broadcast", () => {
    const control = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "control.ts"),
      "utf8",
    );
    // Other paths (a reverted turn, for one) also refresh the list, so count per turn end, not in total.
    const lines = control.split("\n");
    const turnEnds = lines.flatMap((line, i) =>
      line.includes('type: "turn_complete"') ? [i] : [],
    );
    expect(turnEnds.length).toBeGreaterThan(0);
    for (const i of turnEnds) {
      // The refresh can follow the broadcast by a line or two (pendingNewChat, for one), so read 12 lines on.
      const nearby = lines.slice(i, i + 12).join("\n");
      expect(nearby, `turn_complete at control.ts line ${i + 1}`).toMatch(/pushFilesRefresh\(\);/);
    }
  });
});
