import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";

/**
 * Standalone deployable blind relay HTTP server (INSP-05).
 * Holds only opaque queued ciphertext frames and a routing token; holds zero decryption keys.
 */

export type BlindRelayHttpFrame = {
  channelId: string;
  sender: "host" | "phone";
  ciphertext: string;
  ts: number;
};

export type BlindRelayServerHandle = {
  url: string;
  port: number;
  pairingToken: string;
  close: () => Promise<void>;
};

export function startBlindRelayServer(opts?: {
  port?: number;
  host?: string;
  pairingToken?: string;
  maxQueuePerChannel?: number;
}): Promise<BlindRelayServerHandle> {
  const pairingToken = opts?.pairingToken?.trim() || randomBytes(24).toString("base64url");
  const maxQueue = Math.max(10, opts?.maxQueuePerChannel ?? 200);
  const queues = new Map<string, BlindRelayHttpFrame[]>();

  const readJson = (req: IncomingMessage): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 512_000) reject(new Error("frame too large"));
      });
      req.on("end", () => {
        try {
          resolve((body ? JSON.parse(body) : {}) as Record<string, unknown>);
        } catch (err) {
          reject(err);
        }
      });
      req.on("error", reject);
    });

  const send = (res: ServerResponse, status: number, payload: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(payload));
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (req.method === "GET" && url.pathname === "/health") {
      send(res, 200, { ok: true, channels: queues.size });
      return;
    }
    const token = String(req.headers["x-relay-token"] || "");
    if (token !== pairingToken) {
      send(res, 401, { ok: false, error: "invalid_token" });
      return;
    }
    if (req.method === "POST" && url.pathname === "/frame") {
      try {
        const body = await readJson(req);
        const channelId = String(body.channelId || "");
        const sender = body.sender;
        const ciphertext = String(body.ciphertext || "");
        if (!channelId || (sender !== "host" && sender !== "phone") || !ciphertext) {
          send(res, 400, { ok: false, error: "invalid_frame" });
          return;
        }
        const q = queues.get(channelId) ?? [];
        q.push({ channelId, sender, ciphertext, ts: Date.now() });
        while (q.length > maxQueue) q.shift();
        queues.set(channelId, q);
        send(res, 200, { ok: true, queued: q.length });
      } catch {
        send(res, 400, { ok: false, error: "bad_request" });
      }
      return;
    }
    if (req.method === "GET" && url.pathname === "/poll") {
      const channelId = url.searchParams.get("channelId") || "";
      const role = url.searchParams.get("role") === "host" ? "host" : "phone";
      const q = queues.get(channelId) ?? [];
      const delivered = q.filter((f) => f.sender !== role);
      queues.set(
        channelId,
        q.filter((f) => f.sender === role),
      );
      send(res, 200, { ok: true, frames: delivered });
      return;
    }
    send(res, 404, { ok: false, error: "not_found" });
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(opts?.port ?? 0, opts?.host ?? "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({
        url: `http://${opts?.host ?? "127.0.0.1"}:${port}`,
        port,
        pairingToken,
        close: () => new Promise<void>((res, rej) => server.close((e) => (e ? rej(e) : res()))),
      });
    });
  });
}
