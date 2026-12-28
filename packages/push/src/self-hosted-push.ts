import type { ApprovalPush, DeviceToken, PushTransporter } from "./providers.js";

/**
 * Self-hosted FOSS push adapters for de-Googled Android / desktop alerts (INSP-07).
 * Supports `ntfy/ntfy` and `gotify/server` with zero proprietary FCM dependency.
 */

export function createNtfyTransporter(opts: {
  serverUrl: string;
  topic: string;
  bearerToken?: string;
  fetchFn?: typeof fetch;
}): PushTransporter {
  const base = opts.serverUrl.replace(/\/+$/, "");
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  return {
    async register(device: DeviceToken): Promise<void> {
      if (!device.token) throw new Error("invalid_push_endpoint");
    },
    async sendApproval(_device: DeviceToken, payload: ApprovalPush): Promise<{ ok: true }> {
      const headers: Record<string, string> = {
        Title: payload.title,
        Priority: "high",
        Tags: "iris,approval",
      };
      if (opts.bearerToken) headers.Authorization = `Bearer ${opts.bearerToken}`;
      const res = await fetchFn(`${base}/${encodeURIComponent(opts.topic)}`, {
        method: "POST",
        headers,
        body: `Approval ${payload.approvalId} on thread ${payload.threadId}`,
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`ntfy HTTP ${res.status}`);
      return { ok: true };
    },
  };
}

export function createGotifyTransporter(opts: {
  serverUrl: string;
  appToken: string;
  fetchFn?: typeof fetch;
}): PushTransporter {
  const base = opts.serverUrl.replace(/\/+$/, "");
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  return {
    async register(device: DeviceToken): Promise<void> {
      if (!device.token) throw new Error("invalid_push_endpoint");
    },
    async sendApproval(_device: DeviceToken, payload: ApprovalPush): Promise<{ ok: true }> {
      const res = await fetchFn(`${base}/message`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "X-Gotify-Key": opts.appToken,
        },
        body: JSON.stringify({
          title: payload.title,
          message: `Approval ${payload.approvalId} on thread ${payload.threadId}`,
          priority: 8,
          extras: { iris: { threadId: payload.threadId, approvalId: payload.approvalId } },
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`gotify HTTP ${res.status}`);
      return { ok: true };
    },
  };
}
