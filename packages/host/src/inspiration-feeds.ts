import {
  buildInspirationFeedTargets,
  type InspirationEntry,
  type UpstreamRelease,
} from "./inspiration-scan.js";

/**
 * Rate-limit-free GitHub Atom feed scanner with ETag / If-Modified-Since caching (INSP-39).
 * Uses `github.com/<owner>/<repo>/releases.atom` instead of the 5000/hr REST API.
 */

export type FeedCacheEntry = {
  etag?: string | undefined;
  lastModified?: string | undefined;
  checkedAt: number;
};

export type FeedCacheMap = Record<string, FeedCacheEntry>;

function tagText(xml: string, tag: string): string {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i").exec(xml);
  return (m?.[1] ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
}

/** Parses entries from a GitHub releases Atom feed XML payload. */
export function parseGitHubReleasesAtom(repo: string, xml: string): UpstreamRelease[] {
  const releases: UpstreamRelease[] = [];
  for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const entry = match[1] ?? "";
    const title = tagText(entry, "title");
    const linkMatch = /<link[^>]+href=["']([^"']+)["']/i.exec(entry);
    const url = (linkMatch?.[1] ?? "").trim();
    const idText = tagText(entry, "id");
    const tag = idText.split("/").pop() || title;
    const publishedAt = tagText(entry, "updated") || undefined;
    if (!url || !tag) continue;
    releases.push({ repo, tag, title: title || tag, url, ...(publishedAt ? { publishedAt } : {}) });
  }
  return releases;
}

/** Fetches Atom feeds conditionally using ETag / If-Modified-Since so unchanged repos return 304. */
export async function fetchInspirationAtomUpdates(
  entries: readonly InspirationEntry[],
  opts?: {
    cache?: FeedCacheMap;
    limit?: number;
    categoryMatch?: string;
    fetchFn?: typeof fetch;
    now?: () => number;
  },
): Promise<{
  releases: UpstreamRelease[];
  cache: FeedCacheMap;
  fetched: number;
  notModified: number;
  failed: number;
}> {
  const targets = buildInspirationFeedTargets(entries, {
    ...(opts?.categoryMatch ? { categoryMatch: opts.categoryMatch } : {}),
  }).slice(0, opts?.limit ?? 30);
  const fetchFn = opts?.fetchFn ?? globalThis.fetch;
  const now = opts?.now ?? Date.now;
  const nextCache: FeedCacheMap = { ...(opts?.cache ?? {}) };
  const releases: UpstreamRelease[] = [];
  let fetched = 0;
  let notModified = 0;
  let failed = 0;

  for (const t of targets) {
    const prev = nextCache[t.url];
    const headers: Record<string, string> = { "User-Agent": "iris-inspiration-scan" };
    if (prev?.etag) headers["If-None-Match"] = prev.etag;
    if (prev?.lastModified) headers["If-Modified-Since"] = prev.lastModified;
    try {
      const res = await fetchFn(t.url, { headers, signal: AbortSignal.timeout(8_000) });
      if (res.status === 304) {
        notModified += 1;
        nextCache[t.url] = { ...prev, checkedAt: now() };
        continue;
      }
      if (!res.ok) {
        failed += 1;
        continue;
      }
      fetched += 1;
      const xml = await res.text();
      releases.push(...parseGitHubReleasesAtom(t.repo, xml).slice(0, 3));
      nextCache[t.url] = {
        etag: res.headers.get("etag") ?? prev?.etag,
        lastModified: res.headers.get("last-modified") ?? prev?.lastModified,
        checkedAt: now(),
      };
    } catch {
      failed += 1;
    }
  }
  return { releases, cache: nextCache, fetched, notModified, failed };
}
