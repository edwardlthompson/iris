import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import { irisHome } from "./iris-home.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

/** Locates apps/phone/www relative to the workspace or compiled host package. */
export function resolvePhoneWwwDir(): string | null {
  const candidates = [
    resolve(process.cwd(), "apps/phone/www"),
    resolve(process.cwd(), "../apps/phone/www"),
    resolve(process.cwd(), "../../apps/phone/www"),
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, "index.html"))) return dir;
  }
  return null;
}

function walkFiles(root: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const ent of readdirSync(root, { withFileTypes: true })) {
    if (ent.name.startsWith(".")) continue;
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    const full = join(root, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full, rel));
    else if (ent.isFile()) out.push(rel);
  }
  return out.sort();
}

export function computeUiManifest(wwwDir: string): {
  uiHash: string;
  files: string[];
  generatedAt: number;
} {
  const files = walkFiles(wwwDir);
  const hash = createHash("sha256");
  for (const rel of files) {
    hash.update(rel);
    hash.update(readFileSync(join(wwwDir, rel)));
  }
  return { uiHash: hash.digest("hex").slice(0, 16), files, generatedAt: Date.now() };
}

/** Reads text UI assets (html/js/css/json/svg/webmanifest) for WS OTA sync. */
export function buildUiBundle(wwwDir: string): {
  uiHash: string;
  files: Record<string, string>;
} {
  const manifest = computeUiManifest(wwwDir);
  const files: Record<string, string> = {};
  for (const rel of manifest.files) {
    const ext = extname(rel).toLowerCase();
    if ([".html", ".js", ".css", ".json", ".webmanifest", ".svg"].includes(ext)) {
      files[rel] = readFileSync(join(wwwDir, rel), "utf8");
    }
  }
  return { uiHash: manifest.uiHash, files };
}

/**
 * Answers /pair-code.json with the live pairing record the host writes on start (~/.iris/pair-code.json under
 * irisHome, rule R-05). The phone page reads it from its own origin to auto-pair. This server binds 127.0.0.1 only.
 */
function servePairCode(resHttp: ServerResponse, path = join(irisHome(), "pair-code.json")): void {
  let body: string;
  try {
    body = readFileSync(path, "utf8");
  } catch {
    resHttp.writeHead(404);
    resHttp.end("Not found");
    return;
  }
  resHttp.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  resHttp.end(body);
}

/**
 * Starts the live phone/desktop UI HTTP server on port 8787 (if free) so Desktop (Tauri) and
 * USB-reversed Android load the latest www/ files without rebuilding native installers.
 */
export function startUiOtaServer(
  port = 8787,
  wwwDir = resolvePhoneWwwDir(),
): Promise<Server | null> {
  if (!wwwDir) return Promise.resolve(null);
  if (process.env.VITEST) {
    return new Promise((res) => {
      const server = createServer((req, resHttp) => {
        const rawUrl = (req.url || "/").split("?")[0] || "/";
        if (rawUrl === "/oauth/cb") {
          const parsed = new URL(req.url || "/oauth/cb", "http://127.0.0.1");
          const code = parsed.searchParams.get("code") || "";
          const state = parsed.searchParams.get("state") || "";
          const err = parsed.searchParams.get("error") || "";
          const esc = (s: string) =>
            s.replace(
              /[&<>"']/g,
              (c) =>
                ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
            );
          resHttp.writeHead(200, {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
          });
          resHttp.end(
            `<!doctype html><meta charset="utf-8"><title>Iris OAuth Callback</title><body style="font-family:system-ui;background:#0b1120;color:#e2e8f0;padding:28px">` +
              `<h2>Iris OAuth ${err ? "Error" : "Authorized"}</h2>` +
              (err
                ? `<p>${esc(err)}</p>`
                : `<p>Copy this authorization code back into Iris → MCP Tools:</p><pre id="c" style="background:#1e293b;padding:12px;border-radius:8px;user-select:all">${esc(code)}</pre>` +
                  (state ? `<p><small>state: ${esc(state)}</small></p>` : "") +
                  `<button onclick="navigator.clipboard?.writeText(document.getElementById('c').textContent||'')">Copy Code</button>`) +
              `</body>`,
          );
          return;
        }
        if (rawUrl === "/pair-code.json") {
          servePairCode(resHttp);
          return;
        }
        if (rawUrl === "/ui-manifest.json") {
          const m = computeUiManifest(wwwDir);
          resHttp.writeHead(200, {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
          });
          resHttp.end(JSON.stringify(m));
          return;
        }
        const rel = normalize(rawUrl === "/" ? "/index.html" : rawUrl).replace(/^(\.\.[/\\])+/, "");
        const file = join(wwwDir, rel);
        if (!file.startsWith(wwwDir) || !existsSync(file) || !statSync(file).isFile()) {
          resHttp.writeHead(404);
          resHttp.end("Not found");
          return;
        }
        const mime = MIME[extname(file).toLowerCase()] || "application/octet-stream";
        resHttp.writeHead(200, { "content-type": mime, "cache-control": "no-cache" });
        resHttp.end(readFileSync(file));
      });
      server.once("error", () => res(null));
      server.listen(port, "127.0.0.1", () => res(server));
    });
  }
  return new Promise((res) => {
    const workerCode = `
      const { parentPort, workerData } = require("node:worker_threads");
      const { createHash } = require("node:crypto");
      const { existsSync, readdirSync, readFileSync, statSync } = require("node:fs");
      const { createServer } = require("node:http");
      const { extname, join, normalize } = require("node:path");
      const { port, wwwDir, mimeMap, pairCodePath } = workerData;
      const cache = new Map();
      const server = createServer((req, resHttp) => {
        const rawUrl = (req.url || "/").split("?")[0] || "/";
        if (rawUrl === "/oauth/cb") {
          const parsed = new URL(req.url || "/oauth/cb", "http://127.0.0.1");
          const code = parsed.searchParams.get("code") || "";
          const state = parsed.searchParams.get("state") || "";
          const err = parsed.searchParams.get("error") || "";
          const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c);
          resHttp.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
          resHttp.end(
            '<!doctype html><meta charset="utf-8"><title>Iris OAuth Callback</title><body style="font-family:system-ui;background:#0b1120;color:#e2e8f0;padding:28px">' +
            '<h2>Iris OAuth ' + (err ? 'Error' : 'Authorized') + '</h2>' +
            (err
              ? '<p>' + esc(err) + '</p>'
              : '<p>Copy this authorization code back into Iris → MCP Tools:</p><pre id="c" style="background:#1e293b;padding:12px;border-radius:8px;user-select:all">' + esc(code) + '</pre>' +
                (state ? '<p><small>state: ' + esc(state) + '</small></p>' : '') +
                '<button onclick="navigator.clipboard?.writeText(document.getElementById(&quot;c&quot;).textContent||&quot;&quot;)">Copy Code</button>') +
            '</body>',
          );
          return;
        }
        if (rawUrl === "/pair-code.json") {
          let pairBody = null;
          try { pairBody = readFileSync(pairCodePath, "utf8"); } catch (e) { pairBody = null; }
          if (pairBody === null) { resHttp.writeHead(404); resHttp.end("Not found"); return; }
          resHttp.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
          resHttp.end(pairBody);
          return;
        }
        if (rawUrl === "/ui-manifest.json") {
          const files = [];
          const walk = (r, p = "") => {
            for (const e of readdirSync(r, { withFileTypes: true })) {
              if (e.name.startsWith(".")) continue;
              const rel = p ? p + "/" + e.name : e.name;
              if (e.isDirectory()) walk(join(r, e.name), rel);
              else if (e.isFile()) files.push(rel);
            }
          };
          walk(wwwDir);
          files.sort();
          const h = createHash("sha256");
          for (const f of files) { h.update(f); h.update(readFileSync(join(wwwDir, f))); }
          resHttp.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
          resHttp.end(JSON.stringify({ uiHash: h.digest("hex").slice(0, 16), files, generatedAt: Date.now() }));
          return;
        }
        const rel = normalize(rawUrl === "/" ? "/index.html" : rawUrl).replace(/^(\\.\\.[/\\\\])+/, "");
        const file = join(wwwDir, rel);
        if (!file.startsWith(wwwDir) || !existsSync(file)) { resHttp.writeHead(404); resHttp.end("Not found"); return; }
        const st = statSync(file);
        if (!st.isFile()) { resHttp.writeHead(404); resHttp.end("Not found"); return; }
        let entry = cache.get(file);
        if (!entry || entry.mtimeMs !== st.mtimeMs) {
          const body = readFileSync(file);
          const mime = mimeMap[extname(file).toLowerCase()] || "application/octet-stream";
          const etag = '"' + st.mtimeMs.toString(36) + '-' + body.length.toString(36) + '"';
          entry = { mtimeMs: st.mtimeMs, mime, body, etag };
          cache.set(file, entry);
        }
        if (req.headers["if-none-match"] === entry.etag) {
          resHttp.writeHead(304, { etag: entry.etag, "cache-control": "no-cache" });
          resHttp.end();
          return;
        }
        resHttp.writeHead(200, {
          "content-type": entry.mime,
          etag: entry.etag,
          "cache-control": "no-cache",
          "x-content-type-options": "nosniff",
          "x-frame-options": "DENY",
          "referrer-policy": "no-referrer",
          ...(extname(file).toLowerCase() === ".html"
            ? {
                "content-security-policy":
                  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; media-src 'self' data: blob:; connect-src 'self' ws: wss: http: https:; frame-src 'self' blob: data:; object-src 'none'; base-uri 'self'",
              }
            : {}),
        });
        resHttp.end(entry.body);
      });
      server.once("error", () => parentPort.postMessage({ ok: false }));
      server.listen(port, "127.0.0.1", () => parentPort.postMessage({ ok: true }));
    `;
    const worker = new Worker(workerCode, {
      eval: true,
      workerData: { port, wwwDir, mimeMap: MIME, pairCodePath: join(irisHome(), "pair-code.json") },
    });
    worker.unref();
    worker.once("message", (m: { ok?: boolean }) =>
      res(m?.ok ? ({ close: () => void worker.terminate() } as unknown as Server) : null),
    );
    worker.once("error", () => res(null));
  });
}
