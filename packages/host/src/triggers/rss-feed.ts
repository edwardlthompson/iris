import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "../atomic-store.js";
import { assertSafePublicUrlWithDns } from "../ssrf-guard.js";

export interface FeedItem {
  id: string;
  title: string;
  link?: string;
  published?: string;
  summary?: string;
}

function seenFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "feed-seen.json");
}

function stripTags(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse RSS 2.0, Atom, or JSON Feed payloads into normalized items (C-004). */
export function parseFeedItems(raw: string): FeedItem[] {
  const txt = String(raw || "").trim();
  if (!txt) return [];
  if (txt.startsWith("{")) {
    try {
      const obj = JSON.parse(txt) as { items?: Array<Record<string, unknown>> };
      return (obj.items ?? [])
        .map((it) => ({
          id: String(it.id || it.url || it.title || ""),
          title: String(it.title || "(untitled)"),
          ...(typeof it.url === "string" ? { link: it.url } : {}),
          ...(typeof it.date_published === "string" ? { published: it.date_published } : {}),
          ...(typeof it.summary === "string"
            ? { summary: it.summary.slice(0, 300) }
            : typeof it.content_text === "string"
              ? { summary: it.content_text.slice(0, 300) }
              : {}),
        }))
        .filter((x) => Boolean(x.id));
    } catch {
      return [];
    }
  }
  const items: FeedItem[] = [];
  const blocks = txt.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];
  for (const b of blocks) {
    const tag = (name: string) =>
      new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i").exec(b)?.[1];
    const title = stripTags(tag("title") || "(untitled)");
    const atomLink = /<link[^>]+href=["']([^"']+)["']/i.exec(b)?.[1];
    const link = atomLink || stripTags(tag("link") || "");
    const id = stripTags(tag("guid") || tag("id") || "") || link || title;
    const published = stripTags(tag("pubDate") || tag("updated") || tag("published") || "");
    const summary = stripTags(tag("description") || tag("summary") || "").slice(0, 300);
    if (id) {
      items.push({
        id,
        title,
        ...(link ? { link } : {}),
        ...(published ? { published } : {}),
        ...(summary ? { summary } : {}),
      });
    }
  }
  return items;
}

/** Poll an RSS/Atom/JSON feed with SSRF pinning and persistent seen-ID deduplication (C-004). */
export async function pollFeedNewItems(
  feedKey: string,
  url: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; newItems: FeedItem[]; error?: string }> {
  if (fetchFn === fetch) {
    const safe = await assertSafePublicUrlWithDns(url);
    if (!safe.ok) return { ok: false, newItems: [], error: safe.error };
  }
  let body = "";
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return { ok: false, newItems: [], error: `Feed HTTP ${res.status}` };
    body = await res.text();
  } catch (err) {
    return { ok: false, newItems: [], error: err instanceof Error ? err.message : String(err) };
  }
  const items = parseFeedItems(body);
  const store = safeReadJson<Record<string, string[]>>(seenFile(), {});
  const seen = new Set(store[feedKey] ?? []);
  const isBaseline = !(feedKey in store);
  const newItems = isBaseline ? [] : items.filter((it) => !seen.has(it.id));
  for (const it of items) seen.add(it.id);
  store[feedKey] = [...seen].slice(-500);
  atomicWriteJson(seenFile(), store);
  return { ok: true, newItems };
}
