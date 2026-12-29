import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { shredFile } from "./secure-delete.js";

/** Whether this machine lets a test make a file link. Windows needs developer mode or an elevated shell for one. */
function linksAllowed(): boolean {
  const d = mkdtempSync(path.join(tmpdir(), "iris-link-probe-"));
  try {
    writeFileSync(path.join(d, "target"), "x");
    symlinkSync(path.join(d, "target"), path.join(d, "link"));
    return true;
  } catch {
    return false;
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}
const LINKS_ALLOWED = linksAllowed();

describe("shredFile", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "iris-shred-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("overwrites every byte before the file is removed", async () => {
    const file = path.join(dir, "picture.sealed");
    const original = Buffer.alloc(300 * 1024, 0x41); // several write chunks long
    await writeFile(file, original);
    const seen: Buffer[] = [];
    const removed = await shredFile(file, {
      afterOverwrite: async (f) => {
        seen.push(await readFile(f));
      },
    });
    expect(removed).toBe(true);
    expect(seen).toHaveLength(1);
    const left = seen[0]!;
    expect(left.length).toBe(original.length); // still full length: the cut to zero comes after this look
    expect(left.includes(Buffer.alloc(16, 0x41))).toBe(false);
    expect(left.every((b) => b === 0x00)).toBe(false);
    expect(left.every((b) => b === 0xff)).toBe(false);
    expect(new Set(left).size).toBeGreaterThan(200); // the last pass is random bytes
    await expect(stat(file)).rejects.toThrow();
  });

  it("removes an empty file", async () => {
    const file = path.join(dir, "empty");
    await writeFile(file, "");
    expect(await shredFile(file)).toBe(true);
    await expect(stat(file)).rejects.toThrow();
  });

  it("does nothing and reports false when the file is not there", async () => {
    expect(await shredFile(path.join(dir, "never-existed"))).toBe(false);
  });

  it("refuses a folder and leaves everything in it", async () => {
    const sub = path.join(dir, "folder");
    await mkdir(sub);
    await writeFile(path.join(sub, "keep.txt"), "keep me");
    await expect(shredFile(sub)).rejects.toThrow(/not a plain file/);
    expect(await readFile(path.join(sub, "keep.txt"), "utf8")).toBe("keep me");
  });

  it.skipIf(!LINKS_ALLOWED)("refuses a link and never writes through it", async () => {
    const target = path.join(dir, "target.txt");
    await writeFile(target, "keep me");
    const link = path.join(dir, "link.txt");
    await symlink(target, link);
    await expect(shredFile(link)).rejects.toThrow(/not a plain file/);
    expect(await readFile(target, "utf8")).toBe("keep me");
  });

  it("leaves the file in place, overwritten, when something fails after the overwrite", async () => {
    const file = path.join(dir, "half");
    await writeFile(file, Buffer.alloc(1000, 0x42));
    await expect(
      shredFile(file, {
        afterOverwrite: () => {
          throw new Error("stop here");
        },
      }),
    ).rejects.toThrow("stop here");
    const left = await readFile(file);
    expect(left.length).toBe(1000);
    expect(left.includes(Buffer.alloc(16, 0x42))).toBe(false);
  });
});
