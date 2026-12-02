import { ReleaseEventSchema, type ReleaseEvent } from "@iris/protocol";
import { releaseOutcome, type GhRelease, type GhRun } from "./release-state.js";

/** Every minute while a release is in progress, otherwise every fifteen minutes. */
export const POLL_ACTIVE_MS = 60_000;
export const POLL_IDLE_MS = 15 * 60_000;
/** Without a GitHub login the API allows far fewer requests, so the watch checks less often. */
export const POLL_ANONYMOUS_MS = 30 * 60_000;
/** After GitHub refuses or fails, the watch waits this long before its next pass. */
export const POLL_BACKOFF_MS = 30 * 60_000;
/** A release still unfinished this long after the watch first saw it is no longer watched. */
export const WATCH_LIMIT_MS = 24 * 60 * 60_000;

const API = "https://api.github.com";
const RELEASES_PER_PAGE = 20;
const RUNS_PER_PAGE = 50;

export type WatchedRepo = { owner: string; name: string; path: string };
export type Reply = { status: number; etag: string | null; json?: unknown };

/** What the watch keeps between passes: the releases it has handled, and the repos it has seeded. */
export interface SeenStore {
  isSeeded(repo: string): boolean;
  markSeeded(repo: string): void;
  has(key: string): boolean;
  add(key: string, at: number): void;
  save(): void;
}

export interface ReleaseWatchOptions {
  repos(): WatchedRepo[] | Promise<WatchedRepo[]>;
  fetch(url: string, headers: Record<string, string>): Promise<Reply>;
  token(): Promise<string | null>;
  seen: SeenStore;
  emit(event: ReleaseEvent, repoPath: string): void;
  now(): number;
  log?: ((line: string) => void) | undefined;
}

/** How long to wait before the next pass. Pure. */
export function nextPollDelayMs(opts: { active: boolean; authed: boolean }): number {
  if (!opts.authed) return POLL_ANONYMOUS_MS;
  return opts.active ? POLL_ACTIVE_MS : POLL_IDLE_MS;
}

type Got = { ok: true; json: unknown } | { ok: false };

export function createReleaseWatch(opts: ReleaseWatchOptions) {
  // The last ETag and body per URL. A 304 reuses the body, and GitHub does not count it against the rate limit.
  const etags = new Map<string, { etag: string; json: unknown }>();
  // When each unfinished release was first seen, so the watch can give up after WATCH_LIMIT_MS.
  const pendingSince = new Map<string, number>();

  async function getJson(url: string, headers: Record<string, string>): Promise<Got> {
    const cached = etags.get(url);
    let reply: Reply;
    try {
      reply = await opts.fetch(
        url,
        cached ? { ...headers, "If-None-Match": cached.etag } : headers,
      );
    } catch {
      return { ok: false };
    }
    if (reply.status === 304 && cached) return { ok: true, json: cached.json };
    if (reply.status < 200 || reply.status >= 300 || reply.json === undefined) return { ok: false };
    if (reply.etag) etags.set(url, { etag: reply.etag, json: reply.json });
    return { ok: true, json: reply.json };
  }

  function emitRelease(
    repo: WatchedRepo,
    release: GhRelease,
    outcome: "finished" | "failed",
    now: number,
  ): void {
    const parsed = ReleaseEventSchema.safeParse({
      v: 1,
      type: "release",
      repo: `${repo.owner}/${repo.name}`,
      tag: release.tag_name,
      name: release.name || release.tag_name,
      url: release.html_url,
      outcome,
      at: new Date(now).toISOString(),
    });
    if (!parsed.success) {
      opts.log?.(
        `release skipped: ${repo.owner}/${repo.name} ${release.tag_name} does not fit the event`,
      );
      return;
    }
    opts.emit(parsed.data, repo.path);
  }

  return {
    /** One pass over every watched repo. Returns how long to wait before the next pass. */
    async tick(): Promise<number> {
      const now = opts.now();
      const token = await opts.token();
      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "User-Agent": "iris-host",
        "X-GitHub-Api-Version": "2022-11-28",
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      let active = false;
      let failed = false;
      for (const repo of await opts.repos()) {
        const key = `${repo.owner}/${repo.name}`;
        const seeding = !opts.seen.isSeeded(key);
        const listed = await getJson(
          `${API}/repos/${key}/releases?per_page=${RELEASES_PER_PAGE}`,
          headers,
        );
        if (!listed.ok) {
          failed = true;
          continue;
        }
        const releases = listed.json as GhRelease[];
        const unseen = releases.filter((r) => !opts.seen.has(`${key}#${r.tag_name}`));
        let runs: GhRun[] = [];
        if (unseen.length > 0) {
          const got = await getJson(
            `${API}/repos/${key}/actions/runs?per_page=${RUNS_PER_PAGE}`,
            headers,
          );
          if (!got.ok) {
            failed = true;
            continue;
          }
          runs = (got.json as { workflow_runs?: GhRun[] }).workflow_runs ?? [];
        }
        for (const release of unseen) {
          const id = `${key}#${release.tag_name}`;
          const outcome = releaseOutcome(release, runs);
          if (outcome === "pending") {
            active = true;
            const since = pendingSince.get(id) ?? now;
            pendingSince.set(id, since);
            if (now - since > WATCH_LIMIT_MS) {
              pendingSince.delete(id);
              opts.seen.add(id, now);
              opts.log?.(`stopped watching ${id}: not finished after a day`);
            }
            continue;
          }
          pendingSince.delete(id);
          opts.seen.add(id, now);
          // Releases already there when the repo was first seen stay quiet, and so does a cancelled run.
          if (seeding || outcome === "stopped") continue;
          emitRelease(repo, release, outcome, now);
        }
        if (seeding) opts.seen.markSeeded(key);
        opts.seen.save();
      }
      if (failed) return POLL_BACKOFF_MS;
      return nextPollDelayMs({ active, authed: token !== null });
    },
  };
}
