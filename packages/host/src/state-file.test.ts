import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { issueDeviceToken } from "./devices.js";
import { jsonArray, jsonObject, readStateFile } from "./state-file.js";
import { listBots, saveBot } from "./bots-schedules.js";

// Rule R-02 (docs/IRIS_RULES.md): a state file that cannot be read is kept aside, never erased by the next save. A
// reader that treats an unreadable file as empty and then writes the file back loses the owner's data (bots, paired
// devices, routines, connector settings). The helper readStateFile is the one reader for such files.

const fsFlags = vi.hoisted(() => ({ failRename: false }));
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    renameSync: (from: string, to: string) => {
      if (fsFlags.failRename)
        throw Object.assign(new Error("EPERM: simulated lock"), { code: "EPERM" });
      return actual.renameSync(from, to);
    },
  };
});

const SRC = fileURLToPath(new URL(".", import.meta.url));
const savedHome = process.env.IRIS_HOME;
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-state-file-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  fsFlags.failRename = false;
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function keptFiles(dir: string, name: string): string[] {
  return readdirSync(dir).filter((n) => n.startsWith(`${name}.unreadable-`));
}

describe("readStateFile keeps an unreadable file aside (R-02)", () => {
  it("returns the fallback and creates nothing when the file is missing", () => {
    const file = join(home, "missing.json");

    expect(readStateFile(file, [] as number[], jsonArray)).toEqual([]);
    expect(existsSync(file)).toBe(false);
  });

  it("reads a usable file", () => {
    const file = join(home, "ok.json");
    writeFileSync(file, '[{"id":1}]');

    expect(readStateFile(file, [], jsonArray)).toEqual([{ id: 1 }]);
    expect(keptFiles(home, "ok.json")).toEqual([]);
  });

  it("keeps unparseable bytes aside, logs the new name, and returns the fallback", () => {
    const file = join(home, "damaged.json");
    writeFileSync(file, "[{broken");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(readStateFile(file, [] as unknown[], jsonArray)).toEqual([]);

      const kept = keptFiles(home, "damaged.json");
      expect(kept).toHaveLength(1);
      expect(readFileSync(join(home, kept[0]!), "utf8")).toBe("[{broken");
      expect(log.mock.calls.flat().join(" ")).toMatch(/damaged\.json is not usable.*kept as/);
    } finally {
      log.mockRestore();
    }
  });

  it("keeps a file of the wrong shape aside too (an object where a list is expected)", () => {
    const file = join(home, "shape.json");
    writeFileSync(file, '{"not":"a list"}');
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(readStateFile(file, [] as unknown[], jsonArray)).toEqual([]);
      expect(keptFiles(home, "shape.json")).toHaveLength(1);
    } finally {
      log.mockRestore();
    }
  });

  it("throws, and leaves the file in place, when the bytes cannot be kept aside", () => {
    const file = join(home, "locked.json");
    writeFileSync(file, "[{broken");
    fsFlags.failRename = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() => readStateFile(file, [] as unknown[], jsonArray)).toThrow(
        /could not be kept aside/,
      );
      expect(readFileSync(file, "utf8")).toBe("[{broken");
    } finally {
      log.mockRestore();
    }
  });

  it("jsonObject accepts an object and refuses a list", () => {
    expect(jsonObject('{"a":"1"}')).toEqual({ a: "1" });
    expect(() => jsonObject("[]")).toThrow(/JSON object/);
  });
});

describe("the owner's data survives an unreadable file (R-02)", () => {
  it("saving a bot over an unreadable bots.json keeps the damaged bytes and saves the bot", () => {
    const botsFile = join(home, "bots.json");
    writeFileSync(botsFile, "[[ not json");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      saveBot({ name: "Fresh", systemPrompt: "Help." });

      expect(keptFiles(home, "bots.json")).toHaveLength(1);
      expect(listBots().map((b) => b.name)).toEqual(["Fresh"]);
    } finally {
      log.mockRestore();
    }
  });

  it("issuing a device token over an unreadable devices.json keeps the damaged bytes", async () => {
    const devicesFile = join(home, "devices.json");
    writeFileSync(devicesFile, "{{ damaged");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const token = await issueDeviceToken(devicesFile);

      expect(token).toMatch(/^[a-f0-9]{32}$/);
      expect(keptFiles(home, "devices.json")).toHaveLength(1);
    } finally {
      log.mockRestore();
    }
  });
});

/** Non-test .ts files under the host source folder, with forward slashes. */
function hostSources(dir = SRC, base = SRC): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...hostSources(full, base));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts"))
      out.push(relative(base, full).split(sep).join("/"));
  }
  return out;
}

/** Owner-data and learned-state readers that must go through readStateFile. A change that drops it fails here. */
const OWNER_DATA_READERS = [
  "bots-schedules.ts",
  "devices.ts",
  "custom-modes.ts",
  "triggers/routines.ts",
  "github-auth.ts",
  "cli-run-registry.ts",
  "bot-memory.ts",
  "connectors/config.ts",
  "arena-workflow.ts",
  "bot-identity.ts",
  "bot-kb.ts",
  "bot-multimodel.ts",
  "bot-projects.ts",
  "bot-threads.ts",
  "channel-bridge.ts",
  "chat-meta.ts",
  "checkpoints.ts",
  "cli-sessions.ts",
  "connectors/mcp-http.ts",
  "connectors/tasks-contacts.ts",
  "control.ts",
  "diff-comments.ts",
  "goal-loop.ts",
  "image-pipeline.ts",
  "leg-signin-memory.ts",
  "mcp-http.ts",
  "p2-session-modes.ts",
  "pool-subagent-background.ts",
  "push-subs.ts",
  "quiet-digest.ts",
  "rag-store.ts",
  "read-state.ts",
  "recent-repos.ts",
  "repo-sweep.ts",
  "schedule-nl.ts",
  "self-bench.ts",
  "supervisor/mistake-memory.ts",
  "team-board.ts",
  "thread-handoff.ts",
  "usage-snapshots.ts",
];

describe("owner-data readers go through readStateFile (R-02)", () => {
  it.each(OWNER_DATA_READERS)("%s reads its state through readStateFile", (rel) => {
    // A generic call such as readStateFile<T[]>( counts too.
    expect(readFileSync(join(SRC, rel), "utf8")).toMatch(/\breadStateFile(?:<[^()\n]*>)?\(/);
  });
});

/**
 * Reads that return an empty value after a failure, in a module that also writes a file. A later write could keep that
 * empty value and erase the file. Such a read is either converted to readStateFile, or listed in NOT_STATE_READS with
 * the reason it cannot erase anything: a cache, a log, a folder listing, a parser of pasted text, a file read that
 * throws, or a write that reads through a strict reader. Mentioning readStateFile elsewhere in the module does not count.
 */
const NOT_STATE_READS: Record<string, string> = {
  "browser/secrets.ts":
    "A read of a saved bot login store is logged and read as none. Every write reads through readStoreForWrite, which throws on an unreadable store and writes nothing (rule R-18).",
  "control-code-extras.ts":
    "defaultListGitCheckpoints lists the checkpoint refs with a git command, not a file. Nothing is written from its result.",
  "otel-trace.ts":
    "listRecentTraces reads the telemetry log, which is append-only and never rewritten. The reader is read-only.",
  "supervisor/decider.ts":
    "readTurboDecisions reads the decision log, which is append-only and never rewritten. The reader is read-only.",
  "claude-activity.ts":
    "Lists Claude Code's own session folder, and writes one marker per session from each hook event. A marker that cannot be read is rebuilt by the next event.",
  "connectors/thunderbird.ts":
    "Reads the owner's Thunderbird mail database, which Iris never writes. Its write creates a new draft file under a unique name and saves nothing it read.",
  "error-log.ts":
    "A diagnostic log. Its trim reads the file itself and throws on a read error, so an empty read never writes. The recent-errors reader is read-only.",
  "heartbeat.ts":
    "The heartbeat checklist is read only. The one write creates the default template when the file is missing; a read error never writes back what was read.",
  "image-studio-pro.ts":
    "extractComfyWorkflowInputs parses JSON pasted into the page and reads no file. The file's other write downloads a model to its own path.",
  "pool-context.ts":
    "formatLedgerPromptBlock only reads the team ledger via listLedgerRows to inject a prompt summary; it never writes the ledger back. The file's only write is persistPoolSessions (pool-sessions.json), so an unreadable ledger leaves rows.json untouched.",
  "pool-lsp.ts":
    "The silent return means ESLint is not available. The write saves a source file after a code fix is applied to its text, and that read throws on failure, so a failed read cannot overwrite the file.",
  "prefs.ts":
    "Reads are silent by design: a missing prefs file reads as none. Every write reads through readPrefsStrict, which throws on an unreadable file instead of writing over it.",
  "prompt-failure-log.ts":
    "A diagnostic log. Its trim reads the file itself and throws on a read error, so an empty read never writes. The recent-failures reader is read-only.",
  "repo-sweep.ts":
    "The silent returns list a repo's top folder and its workflows folder. The sweep index itself is read through readStateFile.",
  "skill-loader.ts":
    "readSkillLibraries reads the owner's skill-libraries.json, which Iris never writes, and only lists skills from it. No write is built from that list, and a damaged file reads as none and is left as it is.",
  "thread-handoff.ts":
    "readLog reads the last turns of the chat log for a prompt and is read-only. The log is rotated by a read that throws on failure.",
  "venice-models-cache.ts":
    "A cache of the Venice model list. rememberVeniceModels saves the list it is given; a damaged cache reads as none, and the next fetch replaces it.",
  "venice-featured.ts":
    "persistedRetiredVeniceIds only reads the worker list that the daily Venice check writes (venice-models.json). The file's writes are the LiteLLM and OpenCode configs, rebuilt from the lists on each save, so an unreadable worker list leaves the built-in retired list in place and erases nothing.",
};

/** The modules in which an empty read sits beside a write (see NOT_STATE_READS). */
function silentEmptyReaders(): string[] {
  return hostSources().filter((rel) => {
    const text = readFileSync(join(SRC, rel), "utf8");
    if (!/writeFileSync\(|writeFile\(|appendFileSync\(|renameSync\(/.test(text)) return false;
    const lines = text.split("\n");
    return lines.some(
      (line, i) =>
        /catch\s*(?:\(\w*\))?\s*\{/.test(line) &&
        lines.slice(i, i + 4).some((next) => /return\s+(?:\[\]|\{\})\s*;/.test(next)),
    );
  });
}

describe("every writing module's empty read is converted or listed with a reason (R-02)", () => {
  it("no writing module has an empty read that is not listed in NOT_STATE_READS", () => {
    expect(silentEmptyReaders().filter((rel) => !(rel in NOT_STATE_READS))).toEqual([]);
  });

  it("no NOT_STATE_READS entry is left for a module that no longer has the empty read", () => {
    const flagged = new Set(silentEmptyReaders());
    expect(Object.keys(NOT_STATE_READS).filter((rel) => !flagged.has(rel))).toEqual([]);
  });

  it.each(Object.entries(NOT_STATE_READS))("%s gives its reason", (_rel, reason) => {
    expect(reason.trim().length).toBeGreaterThan(40);
  });
});
