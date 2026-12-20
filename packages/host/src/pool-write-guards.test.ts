import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeLockedFile } from "./pool-tools.js";

const dirs: string[] = [];
const repo = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "iris-write-guard-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const lines = (n: number, tag = "line"): string =>
  Array.from({ length: n }, (_, i) => `${tag} ${i + 1}`).join("\n") + "\n";

describe("writing the same content again", () => {
  it("is refused as a step that changed nothing", async () => {
    const dir = repo();
    const body = lines(30);
    expect(await writeLockedFile("a.kt", body, dir)).toContain("Wrote a.kt");
    const again = await writeLockedFile("a.kt", body, dir);
    expect(again).toMatch(/^Rejected: no change\./);
    expect(again).toContain("already holds exactly this content");
    expect(readFileSync(join(dir, "a.kt"), "utf8")).toBe(body);
  });

  it("is a change when only the line endings differ", async () => {
    const dir = repo();
    await writeLockedFile("a.kt", "one\ntwo\n", dir);
    const out = await writeLockedFile("a.kt", "one\r\ntwo\r\n", dir);
    expect(out).toContain("Wrote a.kt");
    expect(readFileSync(join(dir, "a.kt"), "utf8")).toBe("one\r\ntwo\r\n");
  });

  it("does not apply to a new file, an append, or different content", async () => {
    const dir = repo();
    expect(await writeLockedFile("n.txt", "x\n", dir)).toContain("Wrote n.txt");
    expect(await writeLockedFile("n.txt", "y\n", dir)).toContain("Wrote n.txt");
    expect(await writeLockedFile("n.txt", "y\n", dir, "append")).toContain("Appended");
    expect(await writeLockedFile("n.txt", "y\n", dir, "append")).toContain("Appended");
    expect(readFileSync(join(dir, "n.txt"), "utf8")).toBe("y\ny\ny\n");
  });
});

describe("a write that shrinks a file a lot", () => {
  it("says how many lines it dropped, and still writes", async () => {
    const dir = repo();
    writeFileSync(join(dir, "big.kt"), lines(270));
    const out = await writeLockedFile("big.kt", lines(222, "new"), dir);
    expect(out).toContain("Wrote big.kt (223 lines)");
    expect(out).toContain("Note: big.kt had 271 lines and now has 223, so this write dropped 48.");
    expect(out).toContain("edit_file");
    expect(readFileSync(join(dir, "big.kt"), "utf8")).toBe(lines(222, "new"));
  });

  it("stays quiet about a small file, a small shrink, and a file that grew", async () => {
    const dir = repo();
    writeFileSync(join(dir, "small.kt"), lines(30));
    expect(await writeLockedFile("small.kt", lines(2, "new"), dir)).not.toContain("Note:");
    writeFileSync(join(dir, "mid.kt"), lines(200));
    expect(await writeLockedFile("mid.kt", lines(190, "new"), dir)).not.toContain("Note:");
    expect(await writeLockedFile("mid.kt", lines(400, "bigger"), dir)).not.toContain("Note:");
  });
});

describe("a write that makes a folder next to a near-identical one", () => {
  const repoWith = (...folders: string[]): string => {
    const dir = repo();
    for (const f of folders) mkdirSync(join(dir, f), { recursive: true });
    return dir;
  };

  it("points out the likely typo, and still writes the file", async () => {
    const dir = repoWith("src/org/aetherfeed/desktop");
    const out = await writeLockedFile("src/org/setherfeed/desktop/Hub.kt", "class Hub\n", dir);
    expect(out).toContain("Wrote src/org/setherfeed/desktop/Hub.kt");
    expect(out).toContain(
      'Note: this created the new folder "src/org/setherfeed", next to the existing "src/org/aetherfeed".',
    );
    expect(out).toContain("delete the new file");
    expect(readFileSync(join(dir, "src/org/setherfeed/desktop/Hub.kt"), "utf8")).toBe(
      "class Hub\n",
    );
  });

  it("says nothing for a new file in a folder that exists", async () => {
    const dir = repoWith("src/org/aetherfeed");
    expect(await writeLockedFile("src/org/aetherfeed/New.kt", "x\n", dir)).not.toContain("Note:");
  });

  it("says nothing for a new folder that is not close to any other", async () => {
    const dir = repoWith("src/auth", "src/storage");
    expect(await writeLockedFile("src/billing/Invoice.kt", "x\n", dir)).not.toContain("Note:");
  });

  it("does not treat a plural as a typo", async () => {
    const dir = repoWith("src/test", "src/util", "src/model");
    for (const p of ["src/tests/a.kt", "src/utils/a.kt", "src/models/a.kt"]) {
      expect(await writeLockedFile(p, "x\n", dir)).not.toContain("Note:");
    }
  });

  it("does not warn for a short name that is one letter off, because that is too common", async () => {
    const dir = repoWith("src/ios", "src/app");
    expect(await writeLockedFile("src/ipos/a.kt", "x\n", dir)).not.toContain("Note:");
    expect(await writeLockedFile("src/apq/a.kt", "x\n", dir)).not.toContain("Note:");
  });
});
