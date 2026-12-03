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

/** Search the web via DuckDuckGo HTML endpoint and return top 6 titles + URLs + snippets. */
export async function webSearchDocs(
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const q = String(query || "").trim();
  if (!q) return "Rejected: search query cannot be empty.";
  try {
    const res = await fetchImpl(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      signal: AbortSignal.timeout(12_000),
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Iris/0.5" },
    });
    if (!res.ok) return `Search failed (HTTP ${res.status})`;
    const html = await res.text();
    const results: string[] = [];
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
    return results.length ? results.join("\n") : "(no web results found)";
  } catch (err) {
    return `Search failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300);
  }
}
