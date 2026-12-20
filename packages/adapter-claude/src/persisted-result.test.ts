import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readPersistedResult } from "./persisted-result.js";

describe("readPersistedResult", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-persisted-"));
    mkdirSync(join(root, "projects"), { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("reads the file a notice names, when the file is under the Claude config folder", () => {
    const file = join(root, "projects", "tool-result.txt");
    writeFileSync(file, "the full MCP output");
    const notice = `Output too large. Result saved to ${file}`;
    expect(readPersistedResult(notice, root)).toBe("the full MCP output");
  });

  it("strips the punctuation that ends a sentence after the path", () => {
    const file = join(root, "projects", "out.txt");
    writeFileSync(file, "done");
    expect(readPersistedResult(`Written to ${file}.`, root)).toBe("done");
  });

  it("refuses a file outside the Claude config folder, so the feed cannot read other files", () => {
    const outside = join(tmpdir(), "iris-persisted-outside.txt");
    writeFileSync(outside, "secret");
    try {
      expect(readPersistedResult(`saved to ${outside}`, root)).toBeNull();
    } finally {
      rmSync(outside, { force: true });
    }
  });

  it("returns null for an ordinary result with no notice", () => {
    expect(readPersistedResult("just some tool output", root)).toBeNull();
  });

  it("returns null when the named file does not exist", () => {
    expect(readPersistedResult(`saved to ${join(root, "missing.txt")}`, root)).toBeNull();
  });

  it("returns null when the named path is a folder", () => {
    mkdirSync(join(root, "projects", "a-folder"));
    expect(readPersistedResult(`saved to ${join(root, "projects", "a-folder")}`, root)).toBeNull();
  });
});
