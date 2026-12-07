import { readVeniceKey } from "./venice-key.js";

const PRIVATE_HOST =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1\])/i;

function isSafePublicUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (PRIVATE_HOST.test(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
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

/** Fetch a public documentation or web page and return readable text (SSRF-safe, capped at 12k chars). */
export async function webFetchUrl(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const safe = isSafePublicUrl(url);
  if (!safe) return "Rejected: URL must be a public http(s) address.";
  try {
    const res = await fetchImpl(safe.toString(), {
      signal: AbortSignal.timeout(12_000),
      headers: { "user-agent": "Iris-Agent/0.5 (+https://github.com/edwardlthompson/iris)" },
    });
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

let ddgBlockedUntil = 0;

/** Search the web via DuckDuckGo HTML, falling back to Venice live web search and Wikipedia API. */
export async function webSearchDocs(
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const q = String(query || "").trim();
  if (!q) return "Rejected: search query cannot be empty.";
  try {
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
