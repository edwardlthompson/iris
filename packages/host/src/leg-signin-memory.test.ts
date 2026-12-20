import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { signInLost, wasEverSignedIn } from "./leg-signin-memory.js";

const dirs: string[] = [];
function memFile(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-signin-"));
  dirs.push(dir);
  return join(dir, "legs-signed-in.json");
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("leg sign-in memory", () => {
  it("does not report lost authorization for an installed CLI that was never signed in", () => {
    const file = memFile();
    expect(signInLost("codex", false, true, file)).toBe(false);
    expect(wasEverSignedIn("codex", file)).toBe(false);
  });

  it("reports lost authorization only after the leg was signed in once", () => {
    const file = memFile();
    expect(signInLost("codex", true, true, file)).toBe(false);
    expect(wasEverSignedIn("codex", file)).toBe(true);
    expect(signInLost("codex", false, true, file)).toBe(true);
    expect(signInLost("codex", false, false, file)).toBe(false);
  });
});
