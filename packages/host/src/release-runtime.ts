import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import type { ReleaseEvent } from "@iris/protocol";
import { parseGitHubRemote } from "./github-remote.js";
import { createFileSeenStore } from "./release-seen.js";
import {
  createReleaseWatch,
  POLL_BACKOFF_MS,
  type Reply,
  type WatchedRepo,
} from "./release-watch.js";
import { recentRepoPaths } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);
/** A repo's GitHub remote rarely changes, so it is read again hourly. */
const REMOTE_TTL_MS = 60 * 60_000;
/** The gh login token is read again every ten minutes. */
const TOKEN_TTL_MS = 10 * 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

export interface ReleaseWatchStart {
  /** The host's data folder (IRIS_HOME, or ~/.iris). The seen file lives here. */
  home: string;
  emit(event: ReleaseEvent, repoPath: string): void;
  log?: ((line: string) => void) | undefined;
}

/** owner and name from the repo's origin remote, or null when it is not a GitHub remote. */
async function githubRemote(path: string): Promise<{ owner: string; name: string } | null> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", path, "remote", "get-url", "origin"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 3000,
    });
    return parseGitHubRemote(stdout);
  } catch {
    return null;
  }
}

/** The token from this PC's gh login, or null. It is only ever sent to api.github.com. */
async function ghToken(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("gh", ["auth", "token"], {
      encoding: "utf8",
      timeout: 5000,
      windowsHide: true,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function fetchReply(url: string, headers: Record<string, string>): Promise<Reply> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const etag = res.headers.get("etag");
  if (res.status === 304) return { status: 304, etag };
  if (!res.ok) return { status: res.status, etag: null };
  return { status: res.status, etag, json: await res.json() };
}

/**
 * Starts the release watch: a pass now, then one each time the watch asks for. It follows the repos Iris has been
 * locked to. Returns the function that stops it.
 */
export function startReleaseWatch(opts: ReleaseWatchStart): () => void {
  const remotes = new Map<string, { at: number; repo: { owner: string; name: string } | null }>();
  // The remote is read in a child process, never on the event loop: a pairing reply must not wait behind git.
  const repos = async (): Promise<WatchedRepo[]> => {
    const out: WatchedRepo[] = [];
    for (const path of recentRepoPaths()) {
      const at = Date.now();
      const hit = remotes.get(path);
      const entry =
        hit && at - hit.at < REMOTE_TTL_MS ? hit : { at, repo: await githubRemote(path) };
      remotes.set(path, entry);
      if (entry.repo) out.push({ ...entry.repo, path });
    }
    return out;
  };
  let tokenAt = Number.NEGATIVE_INFINITY;
  let token: string | null = null;
  const currentToken = async (): Promise<string | null> => {
    if (Date.now() - tokenAt >= TOKEN_TTL_MS) {
      token = await ghToken();
      tokenAt = Date.now();
    }
    return token;
  };
  const watch = createReleaseWatch({
    repos,
    fetch: fetchReply,
    token: currentToken,
    seen: createFileSeenStore(join(opts.home, "release-seen.json")),
    emit: opts.emit,
    now: () => Date.now(),
    log: opts.log,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const pass = async (): Promise<void> => {
    let delay = POLL_BACKOFF_MS;
    try {
      delay = await watch.tick();
    } catch (err) {
      opts.log?.(`release watch pass failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (stopped) return;
    timer = setTimeout(() => void pass(), delay);
    timer.unref();
  };
  void pass();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
