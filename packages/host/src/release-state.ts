/** The GitHub REST fields the release watch reads. Pure. */
export type GhAsset = { name: string; state: string };
export type GhRelease = {
  id: number;
  tag_name: string;
  name: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  html_url: string;
  assets: GhAsset[];
};
export type GhRun = {
  id: number;
  head_branch: string | null;
  event: string;
  status: string;
  conclusion: string | null;
};

/**
 * finished: published, every file uploaded, and the newest run for the tag (if there is one) passed.
 * failed: that run failed, or timed out. Never celebrated.
 * stopped: that run was cancelled or skipped. Nothing is shown.
 * pending: still a draft, still uploading, or its run is still going.
 */
export type ReleaseOutcome = "pending" | "finished" | "failed" | "stopped";

const FAILED = new Set(["failure", "timed_out", "startup_failure"]);

export function releaseOutcome(release: GhRelease, runs: GhRun[]): ReleaseOutcome {
  if (release.draft || release.published_at === null) return "pending";
  if (release.assets.some((a) => a.state !== "uploaded")) return "pending";
  const forTag = runs.filter((r) => r.head_branch === release.tag_name);
  if (forTag.length === 0) return "finished";
  const latest = forTag.reduce((a, b) => (b.id > a.id ? b : a));
  if (latest.status !== "completed") return "pending";
  if (latest.conclusion === "success") return "finished";
  if (latest.conclusion !== null && FAILED.has(latest.conclusion)) return "failed";
  return "stopped";
}
