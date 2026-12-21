/**
 * Optional enterprise task & mail connector wiring: Jira, Asana, Trello & Apple Mail (B-012, #156, BL-5).
 * Exposed for all end users even when the owner does not personally use Apple Mail.
 */
export async function jiraSearchIssues(
  opts: { baseUrl: string; email: string; apiToken: string; jql: string },
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ key: string; summary: string; status: string }>> {
  const auth = Buffer.from(`${opts.email}:${opts.apiToken}`).toString("base64");
  const url = `${opts.baseUrl.replace(/\/$/, "")}/rest/api/3/search/jql?${new URLSearchParams({ jql: opts.jql, maxResults: "20" })}`;
  const res = await fetchFn(url, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Jira search failed: HTTP ${res.status}`);
  const data = (await res.json()) as {
    issues?: Array<{ key?: string; fields?: { summary?: string; status?: { name?: string } } }>;
  };
  return (data.issues ?? []).map((i) => ({
    key: i.key ?? "",
    summary: i.fields?.summary ?? "",
    status: i.fields?.status?.name ?? "",
  }));
}

export async function asanaListTasks(
  opts: { token: string; projectGid: string },
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ gid: string; name: string; completed: boolean }>> {
  const url = `https://app.asana.com/api/1.0/projects/${encodeURIComponent(opts.projectGid)}/tasks?opt_fields=name,completed`;
  const res = await fetchFn(url, { headers: { Authorization: `Bearer ${opts.token}` } });
  if (!res.ok) throw new Error(`Asana tasks failed: HTTP ${res.status}`);
  const data = (await res.json()) as {
    data?: Array<{ gid?: string; name?: string; completed?: boolean }>;
  };
  return (data.data ?? []).map((t) => ({
    gid: t.gid ?? "",
    name: t.name ?? "",
    completed: Boolean(t.completed),
  }));
}

export async function trelloListCards(
  opts: { apiKey: string; token: string; boardId: string },
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ id: string; name: string; url: string }>> {
  const qs = new URLSearchParams({ key: opts.apiKey, token: opts.token });
  const url = `https://api.trello.com/1/boards/${encodeURIComponent(opts.boardId)}/cards?${qs}`;
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`Trello cards failed: HTTP ${res.status}`);
  const rows = (await res.json()) as Array<{ id?: string; name?: string; shortUrl?: string }>;
  return rows.map((c) => ({ id: c.id ?? "", name: c.name ?? "", url: c.shortUrl ?? "" }));
}

export function buildAppleMailReadScript(limit = 15): {
  supported: boolean;
  command: string;
  args: string[];
  note: string;
} {
  const n = Math.max(1, Math.min(50, limit));
  const script = `tell application "Mail" to get {subject, sender} of messages 1 thru ${n} of inbox`;
  return {
    supported: process.platform === "darwin",
    command: "osascript",
    args: ["-e", script],
    note: "Apple Mail JXA/AppleScript connector (macOS hosts only).",
  };
}
