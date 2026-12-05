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
    const turnEnds = control.match(/type: "turn_complete"/g)?.length ?? 0;
    const pushes = control.match(/pushFilesRefresh\(\);/g)?.length ?? 0;
    expect(turnEnds).toBeGreaterThan(0);
    expect(pushes).toBe(turnEnds);
  });
});
