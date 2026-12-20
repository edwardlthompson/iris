import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { pathToFileURL } from "node:url";

/** LSP positions are 0-based lines and UTF-16 characters, as the server sends them. */
export interface LspPosition {
  line: number;
  character: number;
}
export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}
export interface LspTextEdit {
  range: LspRange;
  newText: string;
}
export interface LspMessage {
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string };
}

const CONTENT_MODIFIED = -32801;

/** Frame one JSON-RPC message the way LSP expects: a Content-Length header, a blank line, then the body. */
export function encodeLspMessage(message: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(message), "utf8");
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii"), body]);
}

/** Collects bytes from a server's stdout and returns each complete message as soon as it is whole. */
export class LspFrameReader {
  private buf: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): LspMessage[] {
    this.buf = Buffer.concat([this.buf, chunk]);
    const out: LspMessage[] = [];
    for (;;) {
      const headerEnd = this.buf.indexOf("\r\n\r\n");
      if (headerEnd < 0) break;
      const header = this.buf.subarray(0, headerEnd).toString("ascii");
      const bodyStart = headerEnd + 4;
      const m = /content-length:\s*(\d+)/i.exec(header);
      if (!m) {
        this.buf = this.buf.subarray(bodyStart);
        continue;
      }
      const len = Number(m[1]);
      if (this.buf.length < bodyStart + len) break;
      out.push(
        JSON.parse(this.buf.subarray(bodyStart, bodyStart + len).toString("utf8")) as LspMessage,
      );
      this.buf = this.buf.subarray(bodyStart + len);
    }
    return out;
  }
}

/** True when `cmd args` exits 0, such as `pyright --version`. Runs the real binary, so a broken shim counts as missing. */
export function serverAvailable(cmd: string, args: string[]): boolean {
  const r = spawnSync(cmd, args, { windowsHide: true, timeout: 30_000, stdio: "ignore" });
  return r.status === 0;
}

/** Resolves when the process has exited, or after `ms`. A server still running holds its folder open on Windows. */
function waitForExit(proc: ChildProcessWithoutNullStreams, ms: number): Promise<void> {
  if (proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    proc.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Talks JSON-RPC to one language server over its stdin and stdout. The server is started and stopped by the caller. */
export class LspClient {
  private readonly proc: ChildProcessWithoutNullStreams;
  private readonly reader = new LspFrameReader();
  private readonly pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  private nextId = 1;
  private activeProgress = 0;
  private lastProgressAt = 0;

  constructor(cmd: string, args: string[], cwd: string) {
    this.proc = spawn(cmd, args, { cwd, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    this.proc.stdout.on("data", (chunk: Buffer) => {
      for (const msg of this.reader.push(chunk)) this.onMessage(msg);
    });
    this.proc.stderr.resume();
    this.proc.on("error", (e) => this.failAll(e));
    this.proc.on("exit", () => this.failAll(new Error("language server exited")));
  }

  request(method: string, params: unknown, timeoutMs = 60_000): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.write({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: string, params: unknown): void {
    this.write({ jsonrpc: "2.0", method, params });
  }

  /**
   * Waits until the server reports no running progress and has been quiet for `quietMs`. A server indexes the
   * workspace after it opens, and a rename asked too early misses the files that are not indexed yet.
   */
  async settle(quietMs = 800, minMs = 1500, maxMs = 60_000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      const quiet = this.activeProgress === 0 && Date.now() - this.lastProgressAt >= quietMs;
      if (quiet && Date.now() - start >= minMs) return;
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  async close(): Promise<void> {
    try {
      await this.request("shutdown", null, 10_000);
      this.notify("exit", null);
    } catch {
      // The server did not answer the shutdown. It is killed below.
    }
    if (this.proc.exitCode === null && this.proc.signalCode === null)
      await waitForExit(this.proc, 3_000);
    if (this.proc.exitCode === null && this.proc.signalCode === null) this.proc.kill();
    await waitForExit(this.proc, 3_000);
  }

  private write(msg: unknown): void {
    if (this.proc.stdin.writable) this.proc.stdin.write(encodeLspMessage(msg));
  }

  private onMessage(msg: LspMessage): void {
    if (msg.method === "$/progress") {
      const kind = (msg.params as { value?: { kind?: string } } | undefined)?.value?.kind;
      if (kind === "begin") this.activeProgress++;
      if (kind === "end") this.activeProgress = Math.max(0, this.activeProgress - 1);
      this.lastProgressAt = Date.now();
      return;
    }
    if (msg.id !== undefined && msg.method === undefined) {
      const key = Number(msg.id);
      const p = this.pending.get(key);
      if (!p) return;
      this.pending.delete(key);
      if (msg.error) {
        const err = Object.assign(new Error(msg.error.message), { code: msg.error.code });
        p.reject(err);
      } else {
        p.resolve(msg.result ?? null);
      }
      return;
    }
    // A request from the server (configuration, progress) must be answered, or the server stalls.
    if (msg.id !== undefined && msg.method) {
      const items = (msg.params as { items?: unknown[] } | undefined)?.items;
      const result =
        msg.method === "workspace/configuration" && Array.isArray(items)
          ? items.map(() => null)
          : null;
      this.write({ jsonrpc: "2.0", id: msg.id, result });
    }
  }

  private failAll(e: Error): void {
    for (const p of this.pending.values()) p.reject(e);
    this.pending.clear();
  }
}

export interface LspSessionSpec {
  cmd: string;
  args: string[];
  root: string;
  file: string;
  languageId: string;
  text: string;
  /** Other files to open before `fn` runs. A rename or reference search then covers them even before indexing ends. */
  peers?: Array<{ file: string; text: string }>;
}

/** Start a server, open one document, run `fn`, then shut the server down. */
export async function withLspSession<T>(
  spec: LspSessionSpec,
  fn: (client: LspClient, uri: string) => Promise<T>,
): Promise<T> {
  const client = new LspClient(spec.cmd, spec.args, spec.root);
  try {
    const rootUri = pathToFileURL(spec.root).href;
    await client.request(
      "initialize",
      {
        processId: process.pid,
        rootUri,
        workspaceFolders: [{ uri: rootUri, name: "workspace" }],
        capabilities: {
          workspace: { configuration: true, workspaceEdit: { documentChanges: true } },
          textDocument: {
            hover: { contentFormat: ["markdown", "plaintext"] },
            definition: {},
            rename: {},
          },
          window: { workDoneProgress: true },
        },
      },
      120_000,
    );
    client.notify("initialized", {});
    const uri = pathToFileURL(spec.file).href;
    client.notify("textDocument/didOpen", {
      textDocument: { uri, languageId: spec.languageId, version: 1, text: spec.text },
    });
    for (const peer of spec.peers ?? []) {
      client.notify("textDocument/didOpen", {
        textDocument: {
          uri: pathToFileURL(peer.file).href,
          languageId: spec.languageId,
          version: 1,
          text: peer.text,
        },
      });
    }
    await client.settle();
    return await fn(client, uri);
  } finally {
    await client.close();
  }
}

/** Repeat a query while the server answers null or "content modified", which means it is still analysing. */
export async function queryUntilReady(
  client: LspClient,
  method: string,
  params: unknown,
  budgetMs = 90_000,
): Promise<unknown> {
  const deadline = Date.now() + budgetMs;
  for (;;) {
    try {
      const result = await client.request(method, params);
      if (result !== null || Date.now() > deadline) return result;
    } catch (e) {
      const code = (e as { code?: number }).code;
      if (code !== CONTENT_MODIFIED || Date.now() > deadline) throw e;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}
