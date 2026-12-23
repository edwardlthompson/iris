import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { verifyWebhookAuth } from "./webhook-server.js";

const MAX_BODY_BYTES = 256 * 1024;

export interface WebhookHttpOptions {
  port?: number;
  host?: string;
  getSecret: (routineId: string) => string | undefined;
  onFire: (
    routineId: string,
    rawBody: string,
    headers: Record<string, string>,
  ) => Promise<{
    ok: boolean;
    reason?: string;
  }>;
}

export interface WebhookHttpServer {
  readonly port: number;
  readonly host: string;
  urlFor(routineId: string): string;
  close(): Promise<void>;
}

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("payload_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

/**
 * Mounts an HTTP listener for `POST /hooks/<routineId>` with HMAC-SHA256 / Bearer verification (C-002, #124).
 * Bind to `127.0.0.1` by default; expose externally only behind the user's tunnel/reverse proxy.
 */
export async function startWebhookHttpListener(
  opts: WebhookHttpOptions,
): Promise<WebhookHttpServer> {
  const host = opts.host ?? "127.0.0.1";
  const requestedPort = opts.port ?? 0;

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${host}`);
    const match = url.pathname.match(/^\/hooks\/([A-Za-z0-9_-]{1,80})\/?$/);
    if (req.method !== "POST" || !match) {
      sendJson(res, 404, { ok: false, error: "not_found" });
      return;
    }
    const routineId = match[1]!;
    let rawBody = "";
    try {
      rawBody = await readRawBody(req);
    } catch (err) {
      if (err instanceof Error && err.message === "payload_too_large") {
        sendJson(res, 413, { ok: false, error: "payload_too_large" });
        return;
      }
      sendJson(res, 400, { ok: false, error: "read_failed" });
      return;
    }
    const sig = String(req.headers["x-iris-signature"] ?? "");
    const auth = String(req.headers.authorization ?? "");
    const secret = opts.getSecret(routineId);
    if (!verifyWebhookAuth({ secret, rawBody, signatureHeader: sig, authHeader: auth })) {
      sendJson(res, 401, { ok: false, error: "unauthorized" });
      return;
    }
    const flatHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === "string") flatHeaders[k] = v;
    }
    try {
      const outcome = await opts.onFire(routineId, rawBody, flatHeaders);
      sendJson(res, outcome.ok ? 200 : 400, outcome);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: String(err) });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => resolve());
  });
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : requestedPort;
  return {
    port: actualPort,
    host,
    urlFor: (routineId: string) => `http://${host}:${actualPort}/hooks/${routineId}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
