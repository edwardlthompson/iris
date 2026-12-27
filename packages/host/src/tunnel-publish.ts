import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { addressFileFor, sealAddress } from "@iris/relay-core";

/** One `gh` call's result. `missing` means the gh program is not installed. */
export interface GhResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  missing?: boolean;
}

/** Runs `gh` with these arguments and this text on standard input. */
export type GhRunner = (args: string[], stdin: string) => Promise<GhResult>;

/**
 * The most device files one gist may hold. GitHub's gist listing stops at 300 files and marks itself truncated past that,
 * and the phone reads that listing, so a device whose file falls past the cut cannot reach the tunnel (Dec 2026: 810
 * device files, 300 visible). The publisher keeps the phones seen most recently and leaves the rest out.
 */
export const GIST_FILE_CAP = 250;

export type PublishResult =
  | { ok: true; id: string; ts: number; published: number; truncated: boolean }
  | { ok: false; reason: "no_devices" | "gh_unavailable" | "gh_failed"; detail?: string };

export interface GistPublisherOpts {
  /** Holds the gist's id and the file names it has, so a restart updates the same gist. */
  stateFile: string;
  /** The paired devices' tokens, read at each publication. */
  deviceTokens: () => Promise<string[]>;
  /** Unset: the installed gh. Tests pass a fake. */
  run?: GhRunner;
  now?: () => number;
}

export interface GistPublisher {
  /** The id of the secret gist that holds the sealed addresses, once one exists. */
  gistId(): string | null;
  /** Publishes the tunnel address to every paired device's file. Null withdraws it. Publications run in order. */
  publish(url: string | null): Promise<PublishResult>;
  /** Publishes the last address again, for a device that has just paired. Null when none was ever published. */
  refresh(): Promise<PublishResult | null>;
  /** Resolves once every queued publication has finished. */
  drain(): Promise<void>;
}

interface GistState {
  id: string | null;
  files: string[];
}

const DESCRIPTION = "Iris remote access: one sealed address per paired device";
const DETAIL_MAX = 300;

function readState(file: string): GistState {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<GistState>;
    const files = Array.isArray(parsed.files)
      ? parsed.files.filter((name): name is string => typeof name === "string")
      : [];
    return { id: typeof parsed.id === "string" ? parsed.id : null, files };
  } catch {
    return { id: null, files: [] };
  }
}

function writeState(file: string, state: GistState): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify(state)}\n`, "utf8");
  renameSync(temp, file);
}

/** True when GitHub's answer says its listing of the gist's files was cut short. */
function truncatedOf(stdout: string): boolean {
  try {
    return (JSON.parse(stdout) as { truncated?: unknown }).truncated === true;
  } catch {
    return false;
  }
}

function gistIdOf(stdout: string): string | null {
  try {
    const id = (JSON.parse(stdout) as { id?: unknown }).id;
    return typeof id === "string" && id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

/**
 * The installed gh, with no shell. The request body goes in on standard input, so no address or token is on the
 * command line.
 */
export function runGh(args: string[], stdin: string): Promise<GhResult> {
  return new Promise((resolve) => {
    const child = spawn("gh", args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    // A gh that did not start leaves its input pipe broken; that is reported through the 'error' event below.
    child.stdin.on("error", () => undefined);
    child.on("error", (err: NodeJS.ErrnoException) => {
      resolve({ ok: false, stdout, stderr: err.message, missing: err.code === "ENOENT" });
    });
    child.on("close", (code) => resolve({ ok: code === 0, stdout, stderr }));
    child.stdin.end(stdin);
  });
}

/** Publishes each paired device's sealed address into one secret gist, through the user's existing gh login. */
export function createGistPublisher(opts: GistPublisherOpts): GistPublisher {
  const run = opts.run ?? runGh;
  const now = opts.now ?? Date.now;
  let state = readState(opts.stateFile);
  // The last address handed in. Undefined until the first publication, so a refresh has nothing to send before then.
  let lastUrl: string | null | undefined;
  // Publications run one after another, so the address written last is the one that stays.
  let queue: Promise<unknown> = Promise.resolve();

  async function publishNow(url: string | null): Promise<PublishResult> {
    // The list comes most recent first, so the cap keeps the phones in use and drops the stale ones.
    const tokens = (await opts.deviceTokens()).slice(0, GIST_FILE_CAP);
    if (tokens.length === 0 && state.id === null) return { ok: false, reason: "no_devices" };
    const ts = now();
    const names = tokens.map((token) => addressFileFor(token));
    const files: Record<string, { content: string } | null> = {};
    tokens.forEach((token, i) => {
      files[names[i]!] = { content: sealAddress(token, { url, ts }) };
    });
    // A file for a device that has unpaired is cleared, so its address stops being in the gist.
    if (state.id !== null) {
      for (const old of state.files) if (!names.includes(old)) files[old] = null;
    }
    const body = state.id === null ? { description: DESCRIPTION, public: false, files } : { files };
    const args =
      state.id === null
        ? ["api", "--method", "POST", "/gists", "--input", "-"]
        : ["api", "--method", "PATCH", `/gists/${state.id}`, "--input", "-"];
    const result = await run(args, JSON.stringify(body));
    if (!result.ok) {
      if (result.missing) return { ok: false, reason: "gh_unavailable" };
      // A gist deleted by hand is not updated again: the next publication makes a new one.
      if (state.id !== null && /HTTP 404/.test(result.stderr)) {
        state = { id: null, files: [] };
        writeState(opts.stateFile, state);
      }
      return {
        ok: false,
        reason: "gh_failed",
        detail: result.stderr.trim().slice(0, DETAIL_MAX),
      };
    }
    const id = state.id ?? gistIdOf(result.stdout);
    if (id === null) return { ok: false, reason: "gh_failed", detail: "gh gave no gist id" };
    state = { id, files: names };
    writeState(opts.stateFile, state);
    return { ok: true, id, ts, published: tokens.length, truncated: truncatedOf(result.stdout) };
  }

  function publish(url: string | null): Promise<PublishResult> {
    lastUrl = url;
    const next: Promise<PublishResult> = queue
      .then(() => publishNow(url))
      .catch((err: unknown): PublishResult => ({
        ok: false,
        reason: "gh_failed",
        detail: String(err).slice(0, DETAIL_MAX),
      }));
    queue = next;
    return next;
  }

  return {
    gistId: () => state.id,
    publish,
    refresh: async () => (lastUrl === undefined ? null : publish(lastUrl)),
    drain: () => queue.then(() => undefined),
  };
}
