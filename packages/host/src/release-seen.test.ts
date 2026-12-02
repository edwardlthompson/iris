import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createFileSeenStore } from "./release-seen.js";

function withDir(run: (file: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "iris-seen-"));
  try {
    run(join(dir, "release-seen.json"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("createFileSeenStore", () => {
  it("remembers the releases it has seen and the repos it has seeded, across a reload", () => {
    withDir((file) => {
      const first = createFileSeenStore(file);
      expect(first.has("acme/widget#v1")).toBe(false);
      first.add("acme/widget#v1", 1_700_000_000_000);
      first.markSeeded("acme/widget");
      first.save();

      const again = createFileSeenStore(file);
      expect(again.has("acme/widget#v1")).toBe(true);
      expect(again.isSeeded("acme/widget")).toBe(true);
      expect(again.isSeeded("other/repo")).toBe(false);
    });
  });

  it("starts empty from a file it cannot read", () => {
    withDir((file) => {
      writeFileSync(file, "{not json");
      const store = createFileSeenStore(file);
      expect(store.has("acme/widget#v1")).toBe(false);
      expect(store.isSeeded("acme/widget")).toBe(false);
    });
  });

  it("keeps every release it has seen, so an old one that is still listed is never celebrated again", () => {
    withDir((file) => {
      const store = createFileSeenStore(file);
      store.add("old/repo#v1", 1_600_000_000_000);
      store.save();
      const reloaded = createFileSeenStore(file);
      expect(reloaded.has("old/repo#v1")).toBe(true);
    });
  });
});
