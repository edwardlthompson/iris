import type { FetchFn } from "./google.js";

const NOTION_BASE = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";

export interface NotionSearchHit {
  id: string;
  object: string;
  title: string;
  url: string;
}

function headersOf(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json",
  };
}

function extractTitle(item: Record<string, unknown>): string {
  const props = item.properties as
    Record<string, { type?: string; title?: Array<{ plain_text?: string }> }> | undefined;
  if (props) {
    for (const prop of Object.values(props)) {
      if (prop?.type === "title" && Array.isArray(prop.title)) {
        const t = prop.title
          .map((r) => r.plain_text || "")
          .join("")
          .trim();
        if (t) return t;
      }
    }
  }
  const titleArr = item.title as Array<{ plain_text?: string }> | undefined;
  if (Array.isArray(titleArr)) {
    const t = titleArr
      .map((r) => r.plain_text || "")
      .join("")
      .trim();
    if (t) return t;
  }
  return "(untitled)";
}

export async function notionSearch(opts: {
  token: string;
  query?: string | undefined;
  limit?: number | undefined;
  fetch?: FetchFn | undefined;
}): Promise<NotionSearchHit[]> {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const pageSize = Math.max(1, Math.min(20, Math.round(opts.limit ?? 10)));
  const res = await doFetch(`${NOTION_BASE}/search`, {
    method: "POST",
    headers: headersOf(opts.token),
    body: JSON.stringify({
      ...(opts.query?.trim() ? { query: opts.query.trim() } : {}),
      page_size: pageSize,
    }),
  });
  if (!res.ok) throw new Error(`Notion search returned HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<Record<string, unknown> & { id?: string; object?: string; url?: string }>;
  };
  return (data.results || []).map((r) => ({
    id: String(r.id || ""),
    object: String(r.object || "page"),
    title: extractTitle(r),
    url: String(r.url || ""),
  }));
}

export async function notionReadPage(opts: {
  token: string;
  pageId: string;
  fetch?: FetchFn | undefined;
}): Promise<string> {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const res = await doFetch(
    `${NOTION_BASE}/blocks/${encodeURIComponent(opts.pageId.trim())}/children?page_size=50`,
    { method: "GET", headers: headersOf(opts.token) },
  );
  if (!res.ok) throw new Error(`Notion read returned HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<Record<string, unknown> & { type?: string }>;
  };
  const lines: string[] = [];
  for (const block of data.results || []) {
    const t = block.type;
    if (!t) continue;
    const payload = block[t] as { rich_text?: Array<{ plain_text?: string }> } | undefined;
    const txt = (payload?.rich_text || [])
      .map((r) => r.plain_text || "")
      .join("")
      .trim();
    if (txt) lines.push(txt);
  }
  return lines.join("\n");
}

export async function notionAppendPage(opts: {
  token: string;
  pageId: string;
  text: string;
  fetch?: FetchFn | undefined;
}): Promise<{ blockCount: number }> {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const res = await doFetch(
    `${NOTION_BASE}/blocks/${encodeURIComponent(opts.pageId.trim())}/children`,
    {
      method: "PATCH",
      headers: headersOf(opts.token),
      body: JSON.stringify({
        children: [
          {
            object: "block",
            type: "paragraph",
            paragraph: {
              rich_text: [{ type: "text", text: { content: opts.text.slice(0, 2000) } }],
            },
          },
        ],
      }),
    },
  );
  if (!res.ok) throw new Error(`Notion append returned HTTP ${res.status}`);
  const data = (await res.json()) as { results?: unknown[] };
  return { blockCount: data.results?.length ?? 1 };
}
