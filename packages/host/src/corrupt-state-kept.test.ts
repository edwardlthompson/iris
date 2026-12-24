import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listCheckpoints } from "./checkpoints.js";
import { listInflightRuns, saveInflightRun } from "./inflight-runs.js";

// Rule R-02 (docs/IRIS_RULES.md): when a safety-state file cannot be read, its bytes are kept under a new name and the
// owner is told, before the next write can replace it. Otherwise the next save erases the only record of what was
// running or checkpointed.

// The rename is passed through, so each test sees the real file system. One test makes a single rename fail.
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { ...actual, renameSync: vi.fn(actual.renameSync) };
});

const savedHome = process.env.IRIS_HOME;
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-corrupt-state-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("an unreadable safety-state file is kept, not replaced (R-02)", () => {
  it("keeps an unreadable in-flight registry under a new name, logs it, and lets the next save proceed", () => {
    const damaged = "{not json at all";
    writeFileSync(join(home, "inflight-runs.json"), damaged);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(listInflightRuns()).toEqual([]);

      const kept = readdirSync(home).filter((n) =>
        /^inflight-runs\.json\.unreadable-\d+-[0-9a-f]+$/.test(n),
      );
      expect(kept).toHaveLength(1);
      expect(readFileSync(join(home, kept[0]!), "utf8")).toBe(damaged);
      expect(log.mock.calls.flat().join(" ")).toMatch(
        /inflight-runs\.json is not usable \(.+\); kept as/,
      );

      saveInflightRun({
        id: "after-damage",
        chatKey: "main",
        repoPath: home,
        prompt: "still running",
        stepsCompleted: [],
        updatedAt: new Date().toISOString(),
      });
      expect(listInflightRuns().map((r) => r.id)).toEqual(["after-damage"]);
    } finally {
      log.mockRestore();
    }
  });

  it("does not write over an unreadable registry it cannot keep aside, and logs why", () => {
    const damaged = "{not json at all";
    writeFileSync(join(home, "inflight-runs.json"), damaged);
    vi.mocked(renameSync).mockImplementationOnce(() => {
      throw new Error("the file is locked");
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      saveInflightRun({
        id: "blocked",
        chatKey: "main",
        repoPath: home,
        prompt: "must not replace the damaged registry",
        stepsCompleted: [],
        updatedAt: new Date().toISOString(),
      });

      // The damaged bytes are still under the original name: the save wrote nothing over them.
      expect(readFileSync(join(home, "inflight-runs.json"), "utf8")).toBe(damaged);
      expect(log.mock.calls.flat().join(" ")).toMatch(/registry not updated \(save blocked\)/);
    } finally {
      log.mockRestore();
    }
  });

  it("keeps an unreadable checkpoint list under a new name and logs it", () => {
    const damaged = "[[ broken";
    writeFileSync(join(home, "checkpoints.json"), damaged);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(listCheckpoints(home)).toEqual([]);

      // The read moved the damaged file aside, so the original name is gone and nothing new was written in its place.
      expect(existsSync(join(home, "checkpoints.json"))).toBe(false);
      const kept = readdirSync(home).filter((n) =>
        /^checkpoints\.json\.unreadable-\d+-[0-9a-f]+$/.test(n),
      );
      expect(kept).toHaveLength(1);
      expect(readFileSync(join(home, kept[0]!), "utf8")).toBe(damaged);
      expect(log.mock.calls.flat().join(" ")).toMatch(
        /checkpoints\.json is not usable \(.+\); kept as/,
      );
    } finally {
      log.mockRestore();
    }
  });
});
