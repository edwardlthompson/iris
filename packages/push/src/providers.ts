import { z } from "zod";

export const PushProviderSchema = z.enum(["apns", "fcm", "unifiedpush", "ntfy", "webpush"]);
export type PushProvider = z.infer<typeof PushProviderSchema>;

export type DeviceToken = {
  provider: PushProvider;
  token: string;
};

export type ApprovalPush = {
  threadId: string;
  approvalId: string;
  title: string;
};

export type PushTransporter = {
  register(device: DeviceToken): Promise<void>;
  sendApproval(device: DeviceToken, payload: ApprovalPush): Promise<{ ok: true }>;
};

export function memoryTransporter(): PushTransporter & { sent: ApprovalPush[] } {
  const sent: ApprovalPush[] = [];
  const tokens = new Set<string>();
  return {
    sent,
    async register(device) {
      tokens.add(`${device.provider}:${device.token}`);
    },
    async sendApproval(device, payload) {
      if (!tokens.has(`${device.provider}:${device.token}`)) {
        throw new Error("device_not_registered");
      }
      sent.push(payload);
      return { ok: true };
    },
  };
}

/**
 * Self-hosted HTTP push transporter supporting UnifiedPush, ntfy, Gotify, and generic WebPush relays (D-001).
 * `device.token` holds the target HTTPS endpoint URL (or topic URL for ntfy).
 */
export function httpPushTransporter(opts?: {
  authToken?: string;
  fetchFn?: typeof fetch;
}): PushTransporter {
  const registered = new Set<string>();
  const fn = opts?.fetchFn ?? globalThis.fetch;
  return {
    async register(device) {
      if (!/^https?:\/\//i.test(device.token)) {
        throw new Error("invalid_push_endpoint");
      }
      registered.add(`${device.provider}:${device.token}`);
    },
    async sendApproval(device, payload) {
      const key = `${device.provider}:${device.token}`;
      if (!registered.has(key)) {
        throw new Error("device_not_registered");
      }
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (opts?.authToken) headers.authorization = `Bearer ${opts.authToken}`;
      const body =
        device.provider === "ntfy"
          ? JSON.stringify({
              title: payload.title,
              message: `Approval needed (${payload.approvalId})`,
              tags: ["iris", "approval"],
              click: `iris://approval/${encodeURIComponent(payload.approvalId)}`,
            })
          : JSON.stringify(payload);
      const res = await fn(device.token, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`push_http_${res.status}`);
      return { ok: true };
    },
  };
}
