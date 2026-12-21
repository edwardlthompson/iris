import { recordCostEntry } from "./cost-ledger.js";
import { assertSafePublicUrlWithDns, checkPublicUrl } from "./ssrf-guard.js";
import { readVeniceKey } from "./venice-key.js";

export function isSafePublicUrl(raw: string): URL | null {
  return checkPublicUrl(raw);
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Extract structured metadata (title, publish date, description) from HTML (B-015). */
export function extractPageMeta(html: string): {
  title?: string;
  published?: string;
  description?: string;
} {
  const title = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(html)?.[1]?.trim();
  const published =
    /(?:article:published_time|datePublished)["']\s*(?:content=|:)\s*["']([^"']{4,40})["']/i
      .exec(html)?.[1]
      ?.trim();
  const description = /<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,300})["']/i
    .exec(html)?.[1]
    ?.trim();
  return {
    ...(title ? { title: htmlToText(title) } : {}),
    ...(published ? { published } : {}),
    ...(description ? { description: htmlToText(description) } : {}),
  };
}

/** Detect SPA shells and optionally fall back to headless browser rendering via Playwright (B-015). */
export async function webFetchRendered(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const raw = await webFetchUrl(url, fetchImpl);
  if (
    !raw.startsWith("Rejected:") &&
    raw.length >= 250 &&
    !/__NEXT_DATA__|enable javascript/i.test(raw)
  ) {
    return raw;
  }
  const { runBrowserAction } = await import("./pool-browser.js");
  const nav = await runBrowserAction({ action: "navigate", url, waitMs: 1200 });
  return nav.startsWith("Navigated to") ? nav : raw;
}
export async function webFetchUrl(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const safe = isSafePublicUrl(url);
  if (!safe) return "Rejected: URL must be a public http(s) address.";
  if (fetchImpl === fetch) {
    const dns = await assertSafePublicUrlWithDns(safe.toString());
    if (!dns.ok) return `Rejected: ${dns.error}`;
  }
  try {
    let target = safe;
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop += 1) {
      res = await fetchImpl(target.toString(), {
        redirect: "manual",
        signal: AbortSignal.timeout(12_000),
        headers: { "user-agent": "Iris-Agent/0.5 (+https://github.com/edwardlthompson/iris)" },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) break;
        const nextUrl = isSafePublicUrl(new URL(loc, target).toString());
        if (!nextUrl) return "Rejected: redirect target must be a public http(s) address.";
        if (fetchImpl === fetch) {
          const nextDns = await assertSafePublicUrlWithDns(nextUrl.toString());
          if (!nextDns.ok) return `Rejected: ${nextDns.error}`;
        }
        target = nextUrl;
        continue;
      }
      break;
    }
    if (!res) return "Fetch failed (no response)";
    if (!res.ok) return `Fetch failed (HTTP ${res.status})`;
    const body = await res.text();
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    const text = ctype.includes("html") ? htmlToText(body) : body.trim();
    return text.slice(0, 12_000) || "(empty page)";
  } catch (err) {
    return `Fetch failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300);
  }
}

type VeniceCitation = { title?: string; url?: string; content?: string };

async function searchVeniceWeb(query: string, fetchImpl: typeof fetch): Promise<string[]> {
  const apiKey = readVeniceKey();
  if (!apiKey) return [];
  try {
    const res = await fetchImpl("https://api.venice.ai/api/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "llama-3.3-70b",
        messages: [
          {
            role: "user",
            content: `Search the web and return concise factual findings with numbers and source URLs for: ${query}`,
          },
        ],
        venice_parameters: {
          enable_web_search: "on",
          enable_web_citations: true,
          include_venice_system_prompt: false,
        },
        max_tokens: 700,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      venice_parameters?: { web_search_citations?: VeniceCitation[] };
    };
    const out: string[] = [];
    const summary = data.choices?.[0]?.message?.content?.trim();
    if (summary) out.push(`Summary:\n${summary}`);
    for (const c of (data.venice_parameters?.web_search_citations ?? []).slice(0, 8)) {
      if (!c.url && !c.title) continue;
      out.push(
        `- ${c.title || c.url}\n  ${c.url || ""}${c.content ? `\n  ${c.content.slice(0, 240)}` : ""}`,
      );
    }
    recordCostEntry({
      ts: Date.now(),
      kind: "bot",
      targetId: "web-search",
      targetLabel: "Venice Web Search Fallback",
      model: "llama-3.3-70b",
      tool: "web_search",
      inputTokens: Math.ceil(query.length / 4),
      outputTokens: Math.ceil((summary?.length || 0) / 4),
      costUsd: 0.002,
      turns: 1,
    });
    return out;
  } catch {
    return [];
  }
}

async function searchWikipedia(query: string, fetchImpl: typeof fetch): Promise<string[]> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=5`;
    const res = await fetchImpl(url, {
      signal: AbortSignal.timeout(10_000),
      headers: { "user-agent": "Iris-Agent/0.8 (+https://github.com/edwardlthompson/iris)" },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    return (data.query?.search ?? [])
      .filter((r) => r.title)
      .map((r) => {
        const slug = encodeURIComponent(String(r.title).replace(/ /g, "_"));
        const snippet = htmlToText(r.snippet || "");
        return `- ${r.title} (Wikipedia)\n  https://en.wikipedia.org/wiki/${slug}${snippet ? `\n  ${snippet}` : ""}`;
      });
  } catch {
    return [];
  }
}

async function searchConfiguredProvider(query: string, fetchImpl: typeof fetch): Promise<string[]> {
  const searx = (process.env.SEARXNG_URL || "").trim().replace(/\/+$/, "");
  if (searx && /^https?:\/\//i.test(searx)) {
    try {
      const res = await fetchImpl(
        `${searx}/search?q=${encodeURIComponent(query)}&format=json&engines=google,duckduckgo,bing`,
        { signal: AbortSignal.timeout(8_000) },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ title?: string; url?: string; content?: string }>;
        };
        const rows = (data.results || [])
          .filter((r) => r.title || r.url)
          .slice(0, 8)
          .map(
            (r) =>
              `- ${r.title || r.url}\n  ${r.url || ""}${r.content ? `\n  ${htmlToText(r.content).slice(0, 240)}` : ""}`,
          );
        if (rows.length > 0) return rows;
      }
    } catch {
      /* fall through */
    }
  }
  const braveKey = (process.env.BRAVE_API_KEY || "").trim();
  if (braveKey) {
    try {
      const res = await fetchImpl(
        `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=6`,
        {
          headers: { "X-Subscription-Token": braveKey, accept: "application/json" },
          signal: AbortSignal.timeout(8_000),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
        };
        const rows = (data.web?.results || [])
          .slice(0, 6)
          .map(
            (r) =>
              `- ${r.title || r.url}\n  ${r.url || ""}${r.description ? `\n  ${htmlToText(r.description).slice(0, 240)}` : ""}`,
          );
        if (rows.length > 0) return rows;
      }
    } catch {
      /* fall through */
    }
  }
  const tavilyKey = (process.env.TAVILY_API_KEY || "").trim();
  if (tavilyKey) {
    try {
      const res = await fetchImpl("https://api.tavily.com/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ api_key: tavilyKey, query, max_results: 6 }),
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ title?: string; url?: string; content?: string }>;
        };
        const rows = (data.results || [])
          .slice(0, 6)
          .map(
            (r) =>
              `- ${r.title || r.url}\n  ${r.url || ""}${r.content ? `\n  ${htmlToText(r.content).slice(0, 240)}` : ""}`,
          );
        if (rows.length > 0) return rows;
      }
    } catch {
      /* fall through */
    }
  }
  return [];
}

let ddgBlockedUntil = 0;

/** Search via configured SearXNG/Brave/Tavily, then DuckDuckGo HTML, falling back to spend-tracked Venice & Wikipedia (B-015). */
export async function webSearchDocs(
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const q = String(query || "").trim();
  if (!q) return "Rejected: search query cannot be empty.";
  try {
    const providerRows = await searchConfiguredProvider(q, fetchImpl);
    if (providerRows.length > 0) return providerRows.join("\n");
    const results: string[] = [];
    let lastStatus = 200;
    const skipDdg = fetchImpl === fetch && Date.now() < ddgBlockedUntil;
    if (!skipDdg) {
      const res = await fetchImpl(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
        signal: AbortSignal.timeout(8_000),
        headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Iris/0.5" },
      });
      lastStatus = res.status;
      if (res.status === 200) {
        const html = await res.text();
        const re =
          /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>|class="result__snippet"[^>]*>([\s\S]*?)<\/div>)?/gi;
        let m: RegExpExecArray | null;
        while ((m = re.exec(html)) && results.length < 6) {
          let href = m[1] || "";
          const uddg = /[?&]uddg=([^&]+)/.exec(href);
          if (uddg?.[1]) href = decodeURIComponent(uddg[1]);
          const title = htmlToText(m[2] || "");
          const snippet = htmlToText(m[3] || m[4] || "");
          if (title) results.push(`- ${title}\n  ${href}${snippet ? `\n  ${snippet}` : ""}`);
        }
      }
      if (results.length === 0 && fetchImpl === fetch) {
        ddgBlockedUntil = Date.now() + 10 * 60_000;
      }
    }
    if (results.length > 0) return results.join("\n");
    const [venice, wiki] = await Promise.all([
      searchVeniceWeb(q, fetchImpl),
      searchWikipedia(q, fetchImpl),
    ]);
    const combined = [...venice, ...wiki];
    if (combined.length > 0) return combined.join("\n");
    return lastStatus === 200 ? "(no web results found)" : `Search failed (HTTP ${lastStatus})`;
  } catch (err) {
    return `Search failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300);
  }
}
