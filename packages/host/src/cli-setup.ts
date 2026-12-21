import { posix, win32 } from "node:path";
import { CLI_CATALOG, type CliCatalogEntry, type CliToolId } from "./cli-setup-catalog.js";

export type CliToolStatus = {
  id: CliToolId;
  installed: boolean;
  /** The file the terminal would run, or null when the command is not found. */
  path: string | null;
  version: string | null;
  /** A problem the person should fix, in plain words. */
  warning: string | null;
};

/**
 * True when the first x.y.z number in a version line is at least `min`. A missing or unreadable
 * version is not at least anything, so the caller can tell the person to update.
 */
export function versionAtLeast(line: string | null, min: string): boolean {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(line ?? "");
  if (!found) return false;
  const have = [Number(found[1]), Number(found[2]), Number(found[3])];
  const need = min.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const h = have[i] ?? 0;
    const n = need[i] ?? 0;
    if (h !== n) return h > n;
  }
  return true;
}

export type CliStatusReply = {
  type: "cli_status_result";
  platform: string;
  checkedAt: number;
  catalog: CliCatalogEntry[];
  tools: CliToolStatus[];
};

/** What the check can see. The real probe runs commands; the tests pass fakes. */
export type CliProbe = {
  platform: string;
  /** The PATH of the Iris host process, as it was when the host started. */
  processPath: string;
  /** The PATH the person set in Windows. It is read on every check, so a new install is found without a restart. */
  userPath(): Promise<string>;
  /** Every file the command resolves to, in PATH order. The first one is the one that runs. */
  locate(command: string, pathValue: string): Promise<string[]>;
  /** The first line the program prints for these arguments, or "" when it prints nothing or fails. */
  version(file: string, args: readonly string[]): Promise<string>;
  exists(file: string): boolean;
};

const GROK_CONFLICT =
  "The agent command runs Grok's program, not Cursor's. Install Cursor's CLI, then put its folder first in PATH, or use its full path.";

/** Joins PATH lists in order, dropping repeats. Windows paths compare without regard to case. */
export function mergePaths(separator: string, ...lists: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list.split(separator)) {
      const entry = raw.trim();
      if (!entry) continue;
      const key = separator === ";" ? entry.toLowerCase() : entry;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
    }
  }
  return out.join(separator);
}

/** Reads the file names from where.exe or which. The INFO line where.exe prints for "not found" is skipped. */
export function parseLocateOutput(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^INFO:/i.test(line) || out.includes(line)) continue;
    out.push(line);
  }
  return out;
}

/** Reads the person's Windows PATH from `reg query`, and expands %VARIABLES% the way Windows does. */
export function parseRegPath(output: string, env: NodeJS.ProcessEnv): string {
  const match = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im.exec(output);
  if (!match?.[1]) return "";
  return match[1].trim().replace(/%([^%]+)%/g, (whole: string, name: string) => {
    const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
    const value = key === undefined ? undefined : env[key];
    return value === undefined ? whole : value;
  });
}

/**
 * The Grok installer puts agent.exe next to grok.exe. When the agent command sits there, it is
 * Grok's program, so the check does not run it.
 */
function isGrokCopy(file: string, probe: CliProbe): boolean {
  const lib = probe.platform === "win32" ? win32 : posix;
  return probe.exists(
    lib.join(lib.dirname(file), probe.platform === "win32" ? "grok.exe" : "grok"),
  );
}

function pickLocatedExecutable(matches: readonly string[], platform: string): string | undefined {
  if (matches.length <= 1 || platform !== "win32") return matches[0];
  const rank = (p: string): number => {
    const l = p.toLowerCase();
    if (l.endsWith(".exe")) return 0;
    if (l.endsWith(".cmd")) return 1;
    if (l.endsWith(".bat")) return 2;
    if (l.endsWith(".ps1")) return 3;
    return 4;
  };
  // Only prefer Windows executable shims over extensionless POSIX scripts within the FIRST directory in PATH;
  // never reorder entries across different directories (e.g. cursor-agent\agent.cmd must beat a later .grok\bin\agent.exe).
  const firstDir = win32.dirname(matches[0]!).toLowerCase();
  const sameDir = matches.filter((m) => win32.dirname(m).toLowerCase() === firstDir);
  return [...sameDir].sort((a, b) => rank(a) - rank(b))[0];
}

async function checkOne(
  entry: CliCatalogEntry,
  probe: CliProbe,
  pathValue: string,
): Promise<CliToolStatus> {
  const first = pickLocatedExecutable(await probe.locate(entry.command, pathValue), probe.platform);
  if (!first) return { id: entry.id, installed: false, path: null, version: null, warning: null };
  if (entry.id === "cursor" && isGrokCopy(first, probe)) {
    return { id: entry.id, installed: false, path: first, version: null, warning: GROK_CONFLICT };
  }
  if (!entry.versionArgs) {
    return { id: entry.id, installed: true, path: first, version: null, warning: null };
  }
  const line = (await probe.version(first, entry.versionArgs)).trim();
  if (entry.id === "cursor" && /grok/i.test(line)) {
    return { id: entry.id, installed: false, path: first, version: null, warning: GROK_CONFLICT };
  }
  return {
    id: entry.id,
    installed: true,
    path: first,
    version: line ? line.slice(0, 80) : null,
    warning: null,
  };
}

/** Checks every catalog tool. Tools are checked side by side. */
export async function checkCliTools(
  probe: CliProbe,
  catalog: readonly CliCatalogEntry[] = CLI_CATALOG,
): Promise<CliToolStatus[]> {
  const separator = probe.platform === "win32" ? ";" : ":";
  const pathValue = mergePaths(separator, await probe.userPath(), probe.processPath);
  return Promise.all(catalog.map((entry) => checkOne(entry, probe, pathValue)));
}

/**
 * A reader for the onboarding. Each answer is kept for a short time, so opening the sheet several
 * times in a row does not start a new set of checks each time.
 */
export function createCliStatusReader(
  probe: CliProbe,
  opts: { ttlMs?: number; now?: () => number; catalog?: readonly CliCatalogEntry[] } = {},
): () => Promise<CliStatusReply> {
  const ttlMs = opts.ttlMs ?? 5 * 60_000;
  const now = opts.now ?? Date.now;
  const catalog = opts.catalog ?? CLI_CATALOG;
  let cache: { at: number; reply: CliStatusReply } | null = null;
  let inFlight: Promise<CliStatusReply> | null = null;
  return async () => {
    if (cache && now() - cache.at < ttlMs) return cache.reply;
    if (!inFlight) {
      inFlight = (async () => {
        const checkedAt = now();
        const tools = await checkCliTools(probe, catalog);
        const reply: CliStatusReply = {
          type: "cli_status_result",
          platform: probe.platform,
          checkedAt,
          catalog: [...catalog],
          tools,
        };
        cache = { at: checkedAt, reply };
        return reply;
      })().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
}
