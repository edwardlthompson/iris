import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Slack bidirectional connector over Web API + Events HMAC verification (B-011, #135).
 * Outbound posts should always pass through the approval ladder at the caller.
 */
export function verifySlackEventSignature(opts: {
  signingSecret: string;
  timestamp: string;
  rawBody: string;
  signature: string;
}): boolean {
  const base = `v0:${opts.timestamp}:${opts.rawBody}`;
  const expected = `v0=${createHmac("sha256", opts.signingSecret).update(base).digest("hex")}`;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(opts.signature.trim(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function slackApi(
  token: string,
  method: string,
  init: { query?: Record<string, string>; body?: Record<string, unknown> },
  fetchFn: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const qs = init.query ? `?${new URLSearchParams(init.query)}` : "";
  const res = await fetchFn(`https://slack.com/api/${method}${qs}`, {
    method: init.body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json; charset=utf-8" } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!res.ok) throw new Error(`Slack ${method} HTTP ${res.status}`);
  const data = (await res.json()) as Record<string, unknown>;
  if (data.ok === false)
    throw new Error(`Slack ${method} error: ${String(data.error || "unknown")}`);
  return data;
}

export async function slackListChannels(
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ id: string; name: string }>> {
  const data = await slackApi(
    token,
    "conversations.list",
    { query: { types: "public_channel,private_channel,im", limit: "100" } },
    fetchFn,
  );
  const chans = Array.isArray(data.channels) ? data.channels : [];
  return chans
    .map((c) => c as { id?: string; name?: string; user?: string })
    .filter((c) => Boolean(c.id))
    .map((c) => ({ id: c.id!, name: c.name || c.user || c.id! }));
}

export async function slackReadHistory(
  token: string,
  channelId: string,
  limit = 20,
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ ts: string; user: string; text: string }>> {
  const data = await slackApi(
    token,
    "conversations.history",
    { query: { channel: channelId, limit: String(Math.max(1, Math.min(100, limit))) } },
    fetchFn,
  );
  const msgs = Array.isArray(data.messages) ? data.messages : [];
  return msgs.map((m) => {
    const row = m as { ts?: string; user?: string; text?: string };
    return { ts: row.ts ?? "", user: row.user ?? "", text: row.text ?? "" };
  });
}

export async function slackPostMessage(
  token: string,
  opts: { channel: string; text: string; threadTs?: string },
  fetchFn: typeof fetch = fetch,
): Promise<{ ts: string; channel: string }> {
  const data = await slackApi(
    token,
    "chat.postMessage",
    {
      body: {
        channel: opts.channel,
        text: opts.text,
        ...(opts.threadTs ? { thread_ts: opts.threadTs } : {}),
      },
    },
    fetchFn,
  );
  return { ts: String(data.ts ?? ""), channel: String(data.channel ?? opts.channel) };
}

/**
 * Slack channel reader for tracker routines (FU-03). It reads the newest messages of one channel with the bot token.
 * The token goes only in the Authorization header. It is never put in a URL, a log line or an error message. Message
 * text is untrusted, like email text.
 */
export type SlackMessage = { ts: string; user: string; text: string };

export const SLACK_API_BASE = "https://slack.com/api";
const MESSAGE_CAP = 20;
const TEXT_CAP = 500;
const TIMEOUT_MS = 15_000;

export async function slackListMessages(
  opts: { token: string; channel: string },
  fetchFn: typeof fetch = fetch,
): Promise<SlackMessage[]> {
  const url = new URL(`${SLACK_API_BASE}/conversations.history`);
  url.searchParams.set("channel", opts.channel);
  url.searchParams.set("limit", String(MESSAGE_CAP));
  const res = await fetchFn(url, {
    headers: { Authorization: `Bearer ${opts.token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Slack returned HTTP ${res.status}.`);
  const body = (await res.json()) as { ok?: boolean; error?: unknown; messages?: unknown };
  if (body.ok !== true) {
    const code = typeof body.error === "string" ? body.error.slice(0, 80) : "no reason given";
    throw new Error(`Slack said ${code}.`);
  }
  const out: SlackMessage[] = [];
  for (const raw of Array.isArray(body.messages) ? body.messages : []) {
    if (!raw || typeof raw !== "object") continue;
    const m = raw as Record<string, unknown>;
    if (typeof m.ts !== "string" || typeof m.text !== "string") continue;
    out.push({
      ts: m.ts.slice(0, 40),
      user: typeof m.user === "string" ? m.user.slice(0, 40) : "someone",
      text: m.text.slice(0, TEXT_CAP),
    });
  }
  return out.slice(0, MESSAGE_CAP);
}
