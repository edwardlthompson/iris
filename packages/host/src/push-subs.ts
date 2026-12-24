import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { decryptAtRest, encryptAtRest } from "./at-rest-crypto.js";
import { jsonArray, readStateFile } from "./state-file.js";
import { assertSafePublicUrlWithDns } from "./ssrf-guard.js";

export type PushSubProvider = "ntfy" | "unifiedpush" | "webpush";

export interface PushSubscriptionRecord {
  id: string;
  label: string;
  provider: PushSubProvider;
  endpoint: string;
  authToken?: string;
  createdAt: number;
}

function subsFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "push-subs.enc.json");
}

function writeAll(items: PushSubscriptionRecord[]): void {
  writeFileSync(subsFile(), encryptAtRest(JSON.stringify(items, null, 2)), {
    encoding: "utf8",
    mode: 0o600,
  });
}

/** List configured self-hosted push endpoints (auth tokens redacted from UI views — D-001). */
export function listPushSubs(opts?: { includeSecrets?: boolean }): PushSubscriptionRecord[] {
  // Rule R-02: savePushSub and removePushSub write this list back with its secrets, so an unreadable list is kept aside.
  const rows = readStateFile(subsFile(), [] as PushSubscriptionRecord[], (text) =>
    jsonArray<PushSubscriptionRecord>(decryptAtRest(text.trim())),
  );
  if (opts?.includeSecrets) return rows;
  return rows.map((r) => {
    const copy: PushSubscriptionRecord = {
      id: r.id,
      label: r.label,
      provider: r.provider,
      endpoint: r.endpoint,
      createdAt: r.createdAt,
    };
    if (r.authToken) copy.authToken = "***";
    return copy;
  });
}

export async function savePushSub(input: {
  label: string;
  provider: PushSubProvider;
  endpoint: string;
  authToken?: string;
  skipDns?: boolean;
}): Promise<{ ok: boolean; subs?: PushSubscriptionRecord[]; error?: string }> {
  const endpoint = String(input.endpoint || "").trim();
  if (!/^https?:\/\//i.test(endpoint)) {
    return { ok: false, error: "Endpoint must be an http(s) URL." };
  }
  if (!input.skipDns) {
    const safe = await assertSafePublicUrlWithDns(endpoint);
    if (!safe.ok) return { ok: false, error: safe.error };
  }
  const existing = listPushSubs({ includeSecrets: true });
  const id = `ps-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const rec: PushSubscriptionRecord = {
    id,
    label: String(input.label || input.provider).slice(0, 60),
    provider: input.provider,
    endpoint,
    ...(input.authToken?.trim() ? { authToken: input.authToken.trim() } : {}),
    createdAt: Date.now(),
  };
  existing.push(rec);
  writeAll(existing);
  return { ok: true, subs: listPushSubs() };
}

export function deletePushSub(id: string): PushSubscriptionRecord[] {
  const next = listPushSubs({ includeSecrets: true }).filter((r) => r.id !== id);
  writeAll(next);
  return listPushSubs();
}

/** Dispatch an approval or test alert to all registered self-hosted push endpoints (D-001). */
export async function dispatchPushAlert(
  title: string,
  body: string,
  fetchFn: typeof fetch = fetch,
  skipDns = false,
): Promise<{
  sent: number;
  failed: number;
  results: Array<{ id: string; ok: boolean; error?: string }>;
}> {
  const subs = listPushSubs({ includeSecrets: true });
  let sent = 0;
  let failed = 0;
  const results: Array<{ id: string; ok: boolean; error?: string }> = [];
  for (const s of subs) {
    try {
      if (!skipDns && fetchFn === fetch) {
        const safe = await assertSafePublicUrlWithDns(s.endpoint);
        if (!safe.ok) throw new Error(safe.error);
      }
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (s.authToken) headers.authorization = `Bearer ${s.authToken}`;
      const payload =
        s.provider === "ntfy"
          ? JSON.stringify({ title, message: body, tags: ["iris", "approval"] })
          : JSON.stringify({ title, body, source: "iris", ts: Date.now() });
      const res = await fetchFn(s.endpoint, {
        method: "POST",
        headers,
        body: payload,
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      sent += 1;
      results.push({ id: s.id, ok: true });
    } catch (err) {
      failed += 1;
      results.push({
        id: s.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { sent, failed, results };
}
