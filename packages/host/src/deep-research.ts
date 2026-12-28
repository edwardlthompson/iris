import { webFetchUrl, webSearchDocs } from "./pool-web.js";
import { htmlToCleanMarkdown } from "./web-extract.js";

export interface DeepResearchSource {
  id: number;
  title: string;
  url: string;
  excerpt: string;
}

/**
 * Multi-step Deep Research helper (B-014):
 * Runs web search queries, extracts URLs, fetches top page excerpts, and formats a numbered
 * citation pack so the bot cites claims inline as [1], [2], etc.
 */
export async function gatherDeepResearchSources(
  query: string,
  maxSources = 5,
): Promise<{ sources: DeepResearchSource[]; contextBlock: string }> {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return { sources: [], contextBlock: "" };
  const rawSearch = await webSearchDocs(cleanQ).catch(() => "");
  const urlMatches = [...rawSearch.matchAll(/https?:\/\/[^\s)>\]]+/g)].map((m) => m[0]);
  const uniqueUrls = [...new Set(urlMatches)].slice(0, Math.max(1, Math.min(8, maxSources)));
  const sources: DeepResearchSource[] = [];
  const fetched = await Promise.all(
    uniqueUrls.map(async (url) => {
      const body = await webFetchUrl(url).catch(() => "");
      return { url, body: htmlToCleanMarkdown(body, 1200) };
    }),
  );
  let idx = 1;
  for (const item of fetched) {
    if (!item.body) continue;
    let host = item.url;
    try {
      host = new URL(item.url).hostname;
    } catch {
      /* keep raw */
    }
    sources.push({ id: idx++, title: host, url: item.url, excerpt: item.body });
  }
  const block = sources.length
    ? [
        "[Deep Research Verified Sources — cite inline as [1], [2], etc.]",
        ...sources.map((s) => `[${s.id}] ${s.title} (${s.url})\n${s.excerpt}`),
      ].join("\n\n")
    : rawSearch
      ? `[Web Search Notes]\n${rawSearch.slice(0, 3000)}`
      : "";
  return { sources, contextBlock: block };
}
