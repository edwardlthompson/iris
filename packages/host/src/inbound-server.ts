import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, type Server } from "node:http";
import {
  isSenderAllowed,
  parseInboundChannelPayload,
  type InboundChannelMessage,
} from "./inbound-channels.js";

/** Verify an HMAC-SHA256 webhook signature (`sha256=<hex>` or raw hex) in constant time (B-008). */
export function verifyWebhookHmac(
  rawBody: string,
  secret: string,
  signatureHeader?: string,
): boolean {
  if (!secret || !signatureHeader) return false;
  const sig = signatureHeader.trim().replace(/^sha256=/i, "");
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Optional standalone HTTP inbound webhook server for Telegram/Discord/Slack/generic channels (B-008). */
export function startInboundWebhookServer(opts: {
  port: number;
  host?: string;
  secret: string;
  allowlist: string[];
  onMessage: (msg: InboundChannelMessage) => void | Promise<void>;
}): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const path = (req.url || "/").split("?")[0] || "/";
      const m = /^\/hooks\/channel\/(telegram|discord|slack|generic)$/.exec(path);
      if (req.method !== "POST" || !m) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const channel = m[1] as InboundChannelMessage["channel"];
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(Buffer.from(c)));
      req.on("end", async () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const sig = String(
          req.headers["x-iris-signature"] || req.headers["x-hub-signature-256"] || "",
        );
        const bearer = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
        const authed =
          verifyWebhookHmac(raw, opts.secret, sig) ||
          (Boolean(opts.secret) && bearer === opts.secret);
        if (!authed) {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "unauthorized" }));
          return;
        }
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "invalid_json" }));
          return;
        }
        const parsed = parseInboundChannelPayload(channel, payload);
        if (!parsed) {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true, ignored: true }));
          return;
        }
        if (!isSenderAllowed(parsed.senderId, opts.allowlist)) {
          res.writeHead(403, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "sender_not_allowed" }));
          return;
        }
        await Promise.resolve(opts.onMessage(parsed)).catch(() => {});
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, command: parsed.command ?? null }));
      });
    });
    server.once("error", reject);
    server.listen(opts.port, opts.host ?? "127.0.0.1", () => resolve(server));
  });
}
