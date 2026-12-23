/**
 * Microsoft 365 Outlook & Teams connector over Microsoft Graph v1.0 (B-009, #154, BL-3).
 * Tokens stay strictly in Authorization headers and are never logged.
 */
const GRAPH = "https://graph.microsoft.com/v1.0";

async function graphFetch(
  token: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
  fetchFn: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const res = await fetchFn(`${GRAPH}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  if (!res.ok) throw new Error(`Microsoft Graph ${path} failed: HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

export async function outlookListMessages(
  token: string,
  top = 15,
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ id: string; subject: string; from: string; preview: string }>> {
  const n = Math.max(1, Math.min(50, top));
  const data = await graphFetch(
    token,
    `/me/messages?$top=${n}&$select=id,subject,from,bodyPreview`,
    {},
    fetchFn,
  );
  const rows = Array.isArray(data.value) ? data.value : [];
  return rows.map((r) => {
    const m = r as {
      id?: string;
      subject?: string;
      bodyPreview?: string;
      from?: { emailAddress?: { address?: string } };
    };
    return {
      id: m.id ?? "",
      subject: m.subject ?? "",
      from: m.from?.emailAddress?.address ?? "",
      preview: m.bodyPreview ?? "",
    };
  });
}

export async function outlookCreateDraft(
  token: string,
  opts: { to: string; subject: string; body: string },
  fetchFn: typeof fetch = fetch,
): Promise<{ id: string }> {
  const data = await graphFetch(
    token,
    "/me/messages",
    {
      method: "POST",
      body: {
        subject: opts.subject,
        body: { contentType: "Text", content: opts.body },
        toRecipients: [{ emailAddress: { address: opts.to } }],
      },
    },
    fetchFn,
  );
  return { id: String(data.id ?? "") };
}

export async function outlookListEvents(
  token: string,
  top = 15,
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ id: string; subject: string; start: string; end: string }>> {
  const data = await graphFetch(
    token,
    `/me/events?$top=${Math.max(1, Math.min(50, top))}&$select=id,subject,start,end`,
    {},
    fetchFn,
  );
  const rows = Array.isArray(data.value) ? data.value : [];
  return rows.map((r) => {
    const ev = r as {
      id?: string;
      subject?: string;
      start?: { dateTime?: string };
      end?: { dateTime?: string };
    };
    return {
      id: ev.id ?? "",
      subject: ev.subject ?? "",
      start: ev.start?.dateTime ?? "",
      end: ev.end?.dateTime ?? "",
    };
  });
}

export async function teamsListChats(
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ id: string; topic: string }>> {
  const data = await graphFetch(token, "/me/chats?$top=30", {}, fetchFn);
  const rows = Array.isArray(data.value) ? data.value : [];
  return rows.map((r) => {
    const c = r as { id?: string; topic?: string };
    return { id: c.id ?? "", topic: c.topic ?? c.id ?? "" };
  });
}

export async function teamsPostChatMessage(
  token: string,
  chatId: string,
  content: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ id: string }> {
  const data = await graphFetch(
    token,
    `/chats/${encodeURIComponent(chatId)}/messages`,
    { method: "POST", body: { body: { content } } },
    fetchFn,
  );
  return { id: String(data.id ?? "") };
}
