import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { lockedRepo } from "./workspace-lock.js";
import {
  eventsSince,
  newFeedState,
  recordDiff,
  type FeedEvent,
  type FeedState,
} from "./live-feed-events.js";

const execFileAsync = promisify(execFile);

const feed: FeedState = newFeedState();

/** Edit blocks newer than `since` (0 = a fresh phone, gets the newest screenful). */
export function liveFeedSince(since = 0): FeedEvent[] {
  return eventsSince(feed, since);
}

/** Newest event id this host has issued. A phone ahead of this restarted the host and must reset. */
export function liveFeedHead(): number {
  return feed.nextId - 1;
}

export interface LiveEditedFile {
  name: string;
  add: string;
  del: string;
  mtimeMs: number;
  untracked?: boolean;
}

export interface LiveEditSnapshot {
  files: LiveEditedFile[];
  activeFile: string | null;
  diffText: string;
  updatedAt: number;
}

let cachedSnap: { key: string; at: number; value: LiveEditSnapshot } | null = null;

function lockPath(): string {
  try {
    return lockedRepo().path;
  } catch {
    return process.cwd();
  }
}

async function gitRoot(cwd: string): Promise<string | null> {
  try {
    const top = await execFileAsync("git", ["rev-parse", "--show-toplevel"], {
      cwd,
      windowsHide: true,
      shell: process.platform === "win32",
    });
    return top.stdout.trim();
  } catch {
    return null;
  }
}

function mtimeOf(root: string, rel: string): number {
  try {
    return statSync(resolve(root, rel)).mtimeMs;
  } catch {
    return 0;
  }
}

/** Snapshot of live edited/created files sorted by disk mtime + unified diff of the active file. */
export async function readLiveEditSnapshot(
  pinnedFile?: string,
  cwd = lockPath(),
): Promise<LiveEditSnapshot> {
  const key = `${cwd}:${pinnedFile || ""}`;
  if (cachedSnap && cachedSnap.key === key && Date.now() - cachedSnap.at < 1500) {
    return cachedSnap.value;
  }
  const root = await gitRoot(cwd);
  if (!root) return { files: [], activeFile: null, diffText: "", updatedAt: Date.now() };
  const opts = {
    cwd: root,
    windowsHide: true,
    shell: process.platform === "win32",
    maxBuffer: 8_000_000,
  };
  const map = new Map<string, LiveEditedFile>();
  try {
    const { stdout } = await execFileAsync("git", ["diff", "--numstat", "HEAD"], opts);
    for (const line of stdout.split("\n")) {
      const [add, del, rawName] = line.split("\t");
      if (!rawName) continue;
      const name = rawName.replace(/\\/g, "/").trim();
      if (!name) continue;
      map.set(name, {
        name,
        add: `+${add || "0"}`,
        del: `-${del || "0"}`,
        mtimeMs: mtimeOf(root, name),
      });
    }
  } catch {
    /* ignore */
  }
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["ls-files", "--others", "--exclude-standard"],
      opts,
    );
    for (const raw of stdout.split(/\r?\n/)) {
      const name = raw.replace(/\\/g, "/").trim();
      if (!name || map.has(name)) continue;
      map.set(name, {
        name,
        add: "+new",
        del: "-0",
        mtimeMs: mtimeOf(root, name),
        untracked: true,
      });
    }
  } catch {
    /* ignore */
  }

  const files = [...map.values()].sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 30);
  const target =
    (pinnedFile ? files.find((f) => f.name === pinnedFile) : undefined) ?? files[0] ?? null;
  if (!target || target.name.includes("..")) {
    const val = { files, activeFile: null, diffText: "", updatedAt: Date.now() };
    cachedSnap = { key, at: Date.now(), value: val };
    return val;
  }

  let diffText = "";
  if (target.untracked) {
    try {
      const raw = (await readFile(resolve(root, target.name), "utf8")).slice(0, 120_000);
      const lines = raw.split(/\r?\n/).slice(0, 800);
      diffText = [
        `diff --git a/${target.name} b/${target.name}`,
        `@@ new file (${lines.length} lines) @@`,
        ...lines.map((l) => `+${l}`),
      ].join("\n");
    } catch {
      diffText = "";
    }
  } else {
    try {
      const { stdout } = await execFileAsync("git", ["diff", "-U4", "HEAD", "--", target.name], {
        ...opts,
        maxBuffer: 2_000_000,
      });
      diffText = stdout.slice(0, 150_000);
    } catch {
      diffText = "";
    }
  }

  recordDiff(feed, target.name, diffText, Date.now());
  const val = {
    files,
    activeFile: target.name,
    diffText,
    updatedAt: target.mtimeMs || Date.now(),
  };
  cachedSnap = { key, at: Date.now(), value: val };
  return val;
}
