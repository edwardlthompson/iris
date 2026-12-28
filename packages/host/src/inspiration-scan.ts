export type InspirationStatus = "Adapted" | "Dependency" | "Reference" | "Watch";

export type InspirationEntry = {
  repo: string;
  licence: string;
  status: InspirationStatus;
  area: string;
  notes: string;
  category: string;
};

export type UpstreamRelease = {
  repo: string;
  tag: string;
  title?: string | undefined;
  url: string;
  publishedAt?: string | undefined;
};

const VALID_STATUSES = new Set<InspirationStatus>(["Adapted", "Dependency", "Reference", "Watch"]);
const REPO_CELL_RE = /^`([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)`$/;

/**
 * Parses `docs/INSPIRATION.md` into structured, deduplicated repository entries.
 * Single source of truth: the scanner reads the exact Markdown table the owner maintains.
 */
export function parseInspirationFile(markdown: string): InspirationEntry[] {
  const seen = new Set<string>();
  const out: InspirationEntry[] = [];
  let category = "Uncategorized";
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("## ")) {
      category = line
        .slice(3)
        .replace(/^\d+\.\s*/, "")
        .trim();
      continue;
    }
    if (!line.startsWith("|")) continue;
    const cols = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cols.length < 5) continue;
    const match = REPO_CELL_RE.exec(cols[0] ?? "");
    if (!match) continue;
    const repo = match[1]!;
    const key = repo.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const rawStatus = (cols[2] ?? "Reference") as InspirationStatus;
    const status: InspirationStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : "Reference";
    out.push({
      repo,
      licence: cols[1] ?? "Unknown",
      status,
      area: cols[3] ?? "",
      notes: cols[4] ?? "",
      category,
    });
  }
  return out;
}

/** Builds GitHub release Atom feed targets for selected entries (default: `Watch` + `Adapted`). */
export function buildInspirationFeedTargets(
  entries: readonly InspirationEntry[],
  opts?: {
    statuses?: readonly InspirationStatus[];
    categoryMatch?: string;
    feed?: "releases" | "commits";
  },
): Array<{ repo: string; category: string; status: InspirationStatus; url: string }> {
  const allowed = new Set<InspirationStatus>(opts?.statuses ?? ["Watch", "Adapted"]);
  const filter = opts?.categoryMatch?.toLowerCase().trim();
  const feed = opts?.feed ?? "releases";
  return entries
    .filter((e) => allowed.has(e.status))
    .filter(
      (e) =>
        !filter ||
        e.category.toLowerCase().includes(filter) ||
        e.area.toLowerCase().includes(filter),
    )
    .map((e) => ({
      repo: e.repo,
      category: e.category,
      status: e.status,
      url: `https://github.com/${e.repo}/${feed}.atom`,
    }));
}

/**
 * Formats new upstream releases as `BUILD_PLAN.md` `## News Bot to-dos` checkbox lines,
 * skipping any repo not tracked in `entries` or any URL already recorded in `seenText`.
 */
export function formatInspirationTodos(
  entries: readonly InspirationEntry[],
  releases: readonly UpstreamRelease[],
  seenText: string,
): string[] {
  const byRepo = new Map(entries.map((e) => [e.repo.toLowerCase(), e]));
  const lowerSeen = seenText.toLowerCase();
  const emitted = new Set<string>();
  const lines: string[] = [];
  for (const rel of releases) {
    const entry = byRepo.get(rel.repo.toLowerCase());
    if (!entry) continue;
    const url = rel.url.trim();
    if (!url || lowerSeen.includes(url.toLowerCase()) || emitted.has(url.toLowerCase())) continue;
    emitted.add(url.toLowerCase());
    const cleanTitle = (rel.title || rel.tag).replace(/\s+/g, " ").trim().slice(0, 110);
    const label = entry.status === "Adapted" || entry.status === "Dependency" ? "P2" : "P3";
    lines.push(
      `- [ ] Review \`${entry.repo}\` (${rel.tag}: ${cleanTitle}) for ${entry.area} parity — Label: [AGENT][LOCAL] · Priority: ${label} · ${url}`,
    );
  }
  return lines;
}
