import { readFileSync } from "node:fs";
import type { ReleaseEvent } from "@iris/protocol";
import { describe, expect, it } from "vitest";
import type { GhRelease, GhRun } from "./release-state.js";
import {
  createReleaseWatch,
  nextPollDelayMs,
  POLL_ACTIVE_MS,
  POLL_ANONYMOUS_MS,
  POLL_BACKOFF_MS,
  POLL_IDLE_MS,
  WATCH_LIMIT_MS,
  type SeenStore,
} from "./release-watch.js";

type Fixture = {
  releases: { finished: GhRelease[]; assetsStillUploading: GhRelease[]; draft: GhRelease[] };
  runs: { succeeded: GhRun[]; failed: GhRun[]; running: GhRun[]; none: GhRun[] };
};

const fx = JSON.parse(
  readFileSync(new URL("../test/fixtures/github-release-responses.json", import.meta.url), "utf8"),
) as Fixture;

function one<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error("fixture row missing");
  return row;
}

const repo = { owner: "acme", name: "widget", path: "C:/work/widget" };
const RELEASES_URL = "https://api.github.com/repos/acme/widget/releases?per_page=20";
const RUNS_URL = "https://api.github.com/repos/acme/widget/actions/runs?per_page=50";

type Reply = { status: number; etag: string | null; json?: unknown };

/** A stand-in for api.github.com. The lists change only through set(), which also changes the ETag. */
function fakeGitHub() {
  const state = { releases: [] as GhRelease[], runs: [] as GhRun[], version: 1, failWith: 0 };
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetch = async (url: string, headers: Record<string, string>): Promise<Reply> => {
    calls.push({ url, headers });
    if (state.failWith) return { status: state.failWith, etag: null };
    const etag = `"v${state.version}"`;
    if (headers["If-None-Match"] === etag) return { status: 304, etag };
    const json = url === RUNS_URL ? { workflow_runs: state.runs } : state.releases;
    return { status: 200, etag, json };
  };
  return {
    fetch,
    calls,
    state,
    set(releases: GhRelease[], runs: GhRun[]): void {
      state.releases = releases;
      state.runs = runs;
      state.version += 1;
    },
  };
}

function memorySeen() {
  const seen = new Map<string, number>();
  const seeded = new Set<string>();
  const store: SeenStore = {
    isSeeded: (r) => seeded.has(r),
    markSeeded: (r) => {
      seeded.add(r);
    },
    has: (k) => seen.has(k),
    add: (k, at) => {
      seen.set(k, at);
    },
    save: () => undefined,
  };
  return { store, seen, seeded };
}

function harness(token: string | null = "gh-token") {
  const gh = fakeGitHub();
  const mem = memorySeen();
  const emitted: Array<{ event: ReleaseEvent; repoPath: string }> = [];
  let now = Date.parse("2026-11-30T12:00:00.000Z");
  const watch = createReleaseWatch({
    repos: () => [repo],
    fetch: gh.fetch,
    token: async () => token,
    seen: mem.store,
    emit: (event, repoPath) => {
      emitted.push({ event, repoPath });
    },
    now: () => now,
  });
  return {
    gh,
    seen: mem.seen,
    seeded: mem.seeded,
    emitted,
    tick: () => watch.tick(),
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("createReleaseWatch", () => {
  it("seeds a repo on its first pass, so releases that already finished stay quiet", async () => {
    const h = harness();
    h.gh.set([one(fx.releases.finished)], []);
    const delay = await h.tick();
    expect(h.emitted).toEqual([]);
    expect(h.seen.has("acme/widget#v1.2.0")).toBe(true);
    expect(h.seeded.has("acme/widget")).toBe(true);
    expect(delay).toBe(POLL_IDLE_MS);
  });

  it("celebrates a release that finishes after the seed, once", async () => {
    const h = harness();
    const uploading = one(fx.releases.assetsStillUploading);
    h.gh.set([uploading], [one(fx.runs.running)]);
    expect(await h.tick()).toBe(POLL_ACTIVE_MS);
    expect(h.emitted).toEqual([]);
    expect(h.seen.has("acme/widget#v1.2.1")).toBe(false);

    // The last asset finishes uploading and the run passes.
    const done = {
      ...uploading,
      assets: uploading.assets.map((a) => ({ ...a, state: "uploaded" })),
    };
    h.gh.set([done], [{ ...one(fx.runs.succeeded), head_branch: "v1.2.1" }]);
    expect(await h.tick()).toBe(POLL_IDLE_MS);
    expect(h.emitted).toEqual([
      {
        repoPath: repo.path,
        event: {
          v: 1,
          type: "release",
          repo: "acme/widget",
          tag: "v1.2.1",
          name: "v1.2.1",
          url: "https://github.com/acme/widget/releases/tag/v1.2.1",
          outcome: "finished",
          at: "2026-11-30T12:00:00.000Z",
        },
      },
    ]);

    await h.tick();
    expect(h.emitted).toHaveLength(1);
  });

  it("reports a failed run as failed, and does not celebrate it", async () => {
    const h = harness();
    h.gh.set([one(fx.releases.finished)], []);
    await h.tick();
    const next = {
      ...one(fx.releases.finished),
      id: 201,
      tag_name: "v1.4.0",
      name: "v1.4.0",
      html_url: "https://github.com/acme/widget/releases/tag/v1.4.0",
    };
    h.gh.set(
      [next, one(fx.releases.finished)],
      [{ ...one(fx.runs.failed), head_branch: "v1.4.0" }],
    );
    await h.tick();
    expect(h.emitted.map((e) => e.event.outcome)).toEqual(["failed"]);
    const [first] = h.emitted;
    expect(first?.event.tag).toBe("v1.4.0");
  });

  it("records a cancelled run without reporting it", async () => {
    const h = harness();
    h.gh.set([one(fx.releases.finished)], []);
    await h.tick();
    const next = {
      ...one(fx.releases.finished),
      id: 202,
      tag_name: "v1.5.0",
      name: "v1.5.0",
      html_url: "https://github.com/acme/widget/releases/tag/v1.5.0",
    };
    h.gh.set(
      [next],
      [{ ...one(fx.runs.succeeded), id: 9100, head_branch: "v1.5.0", conclusion: "cancelled" }],
    );
    await h.tick();
    expect(h.emitted).toEqual([]);
    expect(h.seen.has("acme/widget#v1.5.0")).toBe(true);
  });

  it("keeps watching a draft for a day, then stops", async () => {
    const h = harness();
    h.gh.set([one(fx.releases.draft)], []);
    expect(await h.tick()).toBe(POLL_ACTIVE_MS);
    h.advance(WATCH_LIMIT_MS - 60_000);
    expect(await h.tick()).toBe(POLL_ACTIVE_MS);
    expect(h.seen.has("acme/widget#v1.3.0")).toBe(false);
    h.advance(120_000);
    await h.tick();
    expect(h.seen.has("acme/widget#v1.3.0")).toBe(true);
    expect(h.emitted).toEqual([]);
  });

  it("sends the token only to api.github.com, with the agreed User-Agent", async () => {
    const h = harness("gh-token");
    h.gh.set([one(fx.releases.finished)], []);
    await h.tick();
    expect(h.gh.calls.length).toBeGreaterThan(0);
    for (const c of h.gh.calls) {
      expect(c.url.startsWith("https://api.github.com/")).toBe(true);
      expect(c.headers["User-Agent"]).toBe("iris-host");
    }
    expect(h.gh.calls[0]?.headers.Authorization).toBe("Bearer gh-token");
  });

  it("polls every thirty minutes without a token, and sends no Authorization header", async () => {
    const h = harness(null);
    h.gh.set([one(fx.releases.finished)], []);
    expect(await h.tick()).toBe(POLL_ANONYMOUS_MS);
    expect(h.gh.calls[0]?.headers.Authorization).toBeUndefined();
  });

  it("asks for changes with the ETag it last saw, and keeps its state on a 304", async () => {
    const h = harness();
    h.gh.set([one(fx.releases.finished)], []);
    await h.tick();
    await h.tick();
    const releaseCalls = h.gh.calls.filter((c) => c.url === RELEASES_URL);
    expect(releaseCalls[0]?.headers["If-None-Match"]).toBeUndefined();
    expect(releaseCalls[1]?.headers["If-None-Match"]).toBeDefined();
    expect(h.emitted).toEqual([]);
  });

  it("backs off for half an hour when GitHub refuses, and changes no state", async () => {
    const h = harness();
    h.gh.set([one(fx.releases.finished)], []);
    h.gh.state.failWith = 403;
    expect(await h.tick()).toBe(POLL_BACKOFF_MS);
    expect(h.seen.size).toBe(0);
    expect(h.emitted).toEqual([]);
  });
});

describe("nextPollDelayMs", () => {
  it("polls every minute while a release is in progress, with a token", () => {
    expect(nextPollDelayMs({ active: true, authed: true })).toBe(60_000);
  });

  it("polls every fifteen minutes when nothing is in progress, with a token", () => {
    expect(nextPollDelayMs({ active: false, authed: true })).toBe(15 * 60_000);
  });

  it("polls every thirty minutes without a token, whatever is in progress", () => {
    expect(nextPollDelayMs({ active: true, authed: false })).toBe(30 * 60_000);
    expect(nextPollDelayMs({ active: false, authed: false })).toBe(30 * 60_000);
  });
});
