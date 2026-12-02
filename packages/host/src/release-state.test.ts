import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { releaseOutcome, type GhRelease, type GhRun } from "./release-state.js";

type Fixture = {
  releases: { finished: GhRelease[]; assetsStillUploading: GhRelease[]; draft: GhRelease[] };
  runs: { succeeded: GhRun[]; failed: GhRun[]; running: GhRun[]; none: GhRun[] };
};

// Shaped like the GitHub REST responses (the fixture's _source says it is modelled, not a live recording).
const fx = JSON.parse(
  readFileSync(new URL("../test/fixtures/github-release-responses.json", import.meta.url), "utf8"),
) as Fixture;

function one<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error("fixture row missing");
  return row;
}

const finished = one(fx.releases.finished); // v1.2.0, every asset uploaded
const uploading = one(fx.releases.assetsStillUploading); // v1.2.1, one asset still open
const draft = one(fx.releases.draft); // v1.3.0, a draft
const passed = one(fx.runs.succeeded); // run 9001 on v1.2.0, success
const broke = one(fx.runs.failed); // run 9002 on v1.2.0, failure
const busy = one(fx.runs.running); // run 9003 on v1.2.1, in progress

describe("releaseOutcome", () => {
  it("is finished when every asset is uploaded and no run exists for the tag", () => {
    expect(releaseOutcome(finished, fx.runs.none)).toBe("finished");
  });

  it("is finished when the run for the tag succeeded", () => {
    expect(releaseOutcome(finished, [passed])).toBe("finished");
  });

  it("is failed when the run for the tag failed, so it is never celebrated", () => {
    expect(releaseOutcome(finished, [broke])).toBe("failed");
  });

  it("is pending while any asset is still uploading, even when its run passed", () => {
    expect(releaseOutcome(uploading, [{ ...passed, head_branch: "v1.2.1" }])).toBe("pending");
  });

  it("is pending for a draft, and for a release with no publish time", () => {
    expect(releaseOutcome(draft, [])).toBe("pending");
    expect(releaseOutcome({ ...finished, published_at: null }, [])).toBe("pending");
  });

  it("is pending while the run for the tag is still in progress", () => {
    expect(releaseOutcome({ ...finished, tag_name: "v1.2.1" }, [busy])).toBe("pending");
  });

  it("is stopped when the run was cancelled, so nothing is shown", () => {
    expect(releaseOutcome(finished, [{ ...passed, conclusion: "cancelled" }])).toBe("stopped");
  });

  it("uses the newest run for the tag, so a re-run that passed wins", () => {
    expect(releaseOutcome(finished, [broke, { ...passed, id: broke.id + 1 }])).toBe("finished");
  });

  it("ignores runs for other tags", () => {
    expect(releaseOutcome(finished, [{ ...broke, head_branch: "v9.9.9" }])).toBe("finished");
  });
});

// The recording of GitHub's public release list for edwardlthompson/iris, read once on 2026-12-01 with no token and
// User-Agent iris-host (Sprint 31, row 53). Every release there is finished, so the in-progress and draft cases above
// stay modelled.
const recorded = JSON.parse(
  readFileSync(new URL("../test/fixtures/github-releases-recorded.json", import.meta.url), "utf8"),
) as GhRelease[];

describe("the recorded release list", () => {
  it("has the three public releases, all published and none a draft", () => {
    expect(recorded.map((r) => r.tag_name)).toEqual(["v0.4.0", "v0.3.0", "v0.2.1"]);
    expect(recorded.every((r) => r.published_at !== null && r.draft === false)).toBe(true);
  });

  it("reads each recorded release as finished when it has no workflow run to wait for", () => {
    for (const release of recorded) {
      expect(releaseOutcome(release, [])).toBe("finished");
    }
  });
});
