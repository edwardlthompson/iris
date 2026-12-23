import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { lockedRepo } from "./workspace-lock.js";

export type McpServerConfig = {
  name: string;
  command?: string;
  args?: string[];
  url?: string;
  headers?: Record<string, string>;
  env?: Record<string, string>;
};

/** Load stdio and Streamable HTTP MCP configs from `<repo>/.mcp.json`, `<repo>/.cursor/mcp.json`, and `~/.iris/mcp.json`. */
export function loadMcpServerConfigs(root = lockedRepo().path): McpServerConfig[] {
  const irisDir = process.env.IRIS_HOME || join(homedir(), ".iris");
  const absRoot = resolve(root);
  const files = [
    join(absRoot, ".mcp.json"),
    join(absRoot, ".cursor", "mcp.json"),
    join(irisDir, "mcp.json"),
  ];
  const byName = new Map<string, McpServerConfig>();
  for (const file of files) {
    if (!existsSync(file)) continue;
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as {
        mcpServers?: Record<
          string,
          {
            command?: string;
            args?: string[];
            url?: string;
            headers?: Record<string, string>;
            env?: Record<string, string>;
          }
        >;
      };
      for (const [name, cfg] of Object.entries(raw.mcpServers || {})) {
        if (!cfg?.command && !cfg?.url) continue;
        byName.set(name, {
          name,
          ...(cfg.command ? { command: cfg.command } : {}),
          ...(Array.isArray(cfg.args) ? { args: cfg.args } : { args: [] }),
          ...(cfg.url ? { url: cfg.url } : {}),
          ...(cfg.headers ? { headers: cfg.headers } : {}),
          ...(cfg.env ? { env: cfg.env } : {}),
        });
      }
    } catch {
      /* ignore invalid json */
    }
  }
  return [...byName.values()];
}

type PendingReq = {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

type PooledStdioSession = {
  key: string;
  child: ChildProcessWithoutNullStreams;
  nextId: number;
  lineBuf: string;
  pending: Map<number, PendingReq>;
  idleTimer: ReturnType<typeof setTimeout>;
  initialized: Promise<void>;
  dead: boolean;
};

const POOL_IDLE_MS = 5 * 60 * 1000;
const stdioPool = new Map<string, PooledStdioSession>();

function killProcTree(child: ChildProcessWithoutNullStreams): void {
  if (process.platform === "win32" && child.pid) {
    try {
      spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      }).unref();
    } catch {
      /* ignore */
    }
  }
  try {
    child.kill();
  } catch {
    /* ignore */
  }
}

function dropSession(session: PooledStdioSession, err?: Error): void {
  if (session.dead) return;
  session.dead = true;
  clearTimeout(session.idleTimer);
  if (stdioPool.get(session.key) === session) stdioPool.delete(session.key);
  const reason = err ?? new Error("MCP session closed");
  for (const [, p] of session.pending) {
    clearTimeout(p.timer);
    p.reject(reason);
  }
  session.pending.clear();
  killProcTree(session.child);
}

function getStdioSession(cfg: McpServerConfig): PooledStdioSession {
  const key = JSON.stringify({ c: cfg.command, a: cfg.args ?? [], e: cfg.env ?? {} });
  const existing = stdioPool.get(key);
  if (existing && !existing.dead) {
    clearTimeout(existing.idleTimer);
    existing.idleTimer = setTimeout(() => dropSession(existing), POOL_IDLE_MS);
    return existing;
  }
  const cmd = cfg.command || "";
  const child = spawn(cmd, cfg.args ?? [], {
    windowsHide: true,
    shell: process.platform === "win32" && !cmd.toLowerCase().endsWith(".exe"),
    env: { ...process.env, ...(cfg.env || {}) },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const pending = new Map<number, PendingReq>();
  const session: PooledStdioSession = {
    key,
    child,
    nextId: 1,
    lineBuf: "",
    pending,
    dead: false,
    idleTimer: setTimeout(() => dropSession(session), POOL_IDLE_MS),
    initialized: Promise.resolve(),
  };
  child.stdout.on("data", (chunk: Buffer) => {
    session.lineBuf += chunk.toString("utf8");
    const lines = session.lineBuf.split(/\r?\n/);
    session.lineBuf = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) continue;
      try {
        const msg = JSON.parse(trimmed) as {
          id?: number | string;
          method?: string;
          params?: Record<string, unknown>;
          result?: unknown;
          error?: { message?: string };
        };
        if (msg.method && msg.id !== undefined) {
          // Answer MCP server-initiated requests (`roots/list`, `sampling/createMessage`) cleanly (A-039).
          const reply =
            msg.method === "roots/list"
              ? {
                  jsonrpc: "2.0",
                  id: msg.id,
                  result: {
                    roots: [
                      { uri: `file:///${lockedRepo().path.replace(/\\/g, "/")}`, name: "repo" },
                    ],
                  },
                }
              : msg.method === "sampling/createMessage"
                ? {
                    jsonrpc: "2.0",
                    id: msg.id,
                    error: { code: -32601, message: "Sampling requires host LLM opt-in" },
                  }
                : {
                    jsonrpc: "2.0",
                    id: msg.id,
                    error: { code: -32601, message: `Unsupported server method: ${msg.method}` },
                  };
          try {
            session.child.stdin.write(`${JSON.stringify(reply)}\n`);
          } catch {
            /* ignore closed stdin */
          }
          continue;
        }
        if (typeof msg.id !== "number") continue;
        const p = session.pending.get(msg.id);
        if (!p) continue;
        session.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || "MCP error"));
        else p.resolve(msg.result);
      } catch {
        /* ignore non-JSON log line */
      }
    }
  });
  child.on("error", (e) => dropSession(session, e));
  child.on("close", () =>
    dropSession(session, new Error(`MCP server "${cfg.name}" closed without response`)),
  );
  const sendRpc = (method: string, params: Record<string, unknown>, timeoutMs = 15_000) =>
    new Promise<unknown>((resolvePromise, rejectPromise) => {
      if (session.dead) {
        rejectPromise(new Error(`MCP server "${cfg.name}" unavailable`));
        return;
      }
      const id = session.nextId++;
      const timer = setTimeout(() => {
        session.pending.delete(id);
        rejectPromise(new Error(`MCP server "${cfg.name}" timed out`));
      }, timeoutMs);
      session.pending.set(id, { resolve: resolvePromise, reject: rejectPromise, timer });
      try {
        session.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      } catch (err) {
        session.pending.delete(id);
        clearTimeout(timer);
        rejectPromise(err instanceof Error ? err : new Error(String(err)));
      }
    });
  session.initialized = sendRpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "iris", version: "1.4.0" },
  })
    .then(() => {
      if (!session.dead) {
        session.child.stdin.write(
          `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })}\n`,
        );
      }
    })
    .catch((err) => {
      dropSession(session, err instanceof Error ? err : new Error(String(err)));
      throw err;
    });
  stdioPool.set(key, session);
  return session;
}

/** Close all pooled stdio MCP sessions (for host shutdown / tests). */
export function closeAllMcpSessions(): void {
  for (const s of [...stdioPool.values()]) dropSession(s);
}

const httpSessionIds = new Map<string, string>();

async function rpcHttpMcp(
  cfg: McpServerConfig,
  method: string,
  params: Record<string, unknown>,
): Promise<unknown> {
  const url = cfg.url || "";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...(cfg.headers || {}),
  };
  let sid = httpSessionIds.get(url);
  if (!sid) {
    const initRes = await fetch(url, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: { roots: { listChanged: false } },
          clientInfo: { name: "iris", version: "1.4.0" },
        },
      }),
    });
    sid = initRes.headers.get("mcp-session-id") ?? undefined;
    if (sid) httpSessionIds.set(url, sid);
  }
  if (sid) headers["mcp-session-id"] = sid;
  const res = await fetch(url, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method, params }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  const dataLine = text
    .split(/\r?\n/)
    .find((l) => l.startsWith("data:"))
    ?.slice(5)
    .trim();
  const payload = JSON.parse(dataLine || text) as {
    result?: unknown;
    error?: { message?: string };
  };
  if (payload.error) throw new Error(payload.error.message || "MCP HTTP error");
  return payload.result;
}

async function rpcMcpServer(
  cfg: McpServerConfig,
  method: string,
  params: Record<string, unknown>,
): Promise<unknown> {
  if (cfg.url) return rpcHttpMcp(cfg, method, params);
  const session = getStdioSession(cfg);
  await session.initialized;
  return new Promise<unknown>((resolvePromise, rejectPromise) => {
    if (session.dead) {
      rejectPromise(new Error(`MCP server "${cfg.name}" unavailable`));
      return;
    }
    const id = session.nextId++;
    const timer = setTimeout(() => {
      session.pending.delete(id);
      rejectPromise(new Error(`MCP server "${cfg.name}" timed out`));
    }, 15_000);
    session.pending.set(id, { resolve: resolvePromise, reject: rejectPromise, timer });
    try {
      session.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    } catch (err) {
      session.pending.delete(id);
      clearTimeout(timer);
      rejectPromise(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/** List configured MCP servers (stdio + Streamable HTTP) and their available tools. */
export async function listMcpTools(root = lockedRepo().path): Promise<string> {
  const servers = loadMcpServerConfigs(root);
  if (!servers.length)
    return "No MCP servers configured in .mcp.json, .cursor/mcp.json, or ~/.iris/mcp.json.";
  const lines = await Promise.all(
    servers.map(async (s) => {
      try {
        const res = (await rpcMcpServer(s, "tools/list", {})) as {
          tools?: Array<{ name: string; description?: string }>;
        };
        const tools = (res?.tools || []).map(
          (t) => `  - ${t.name}: ${(t.description || "").slice(0, 80)}`,
        );
        return `Server "${s.name}" (${tools.length} tools):\n${tools.join("\n") || "  (none)"}`;
      } catch (err) {
        return `Server "${s.name}": unavailable (${err instanceof Error ? err.message : String(err)})`;
      }
    }),
  );
  return lines.join("\n\n");
}

/** Invoke a tool on a configured MCP server by name (reusing persistent stdio sessions). */
export async function callMcpTool(
  serverName: string,
  toolName: string,
  toolArgs: Record<string, unknown>,
  root = lockedRepo().path,
): Promise<string> {
  const cfg = loadMcpServerConfigs(root).find((s) => s.name === serverName);
  if (!cfg) return `Rejected: MCP server "${serverName}" not found.`;
  try {
    const res = (await rpcMcpServer(cfg, "tools/call", {
      name: toolName,
      arguments: toolArgs || {},
    })) as { content?: Array<{ type?: string; text?: string }> };
    const text = (res?.content || [])
      .map((c) => c.text || JSON.stringify(c))
      .join("\n")
      .trim();
    return text.slice(0, 10_000) || "(empty MCP result)";
  } catch (err) {
    return `MCP call failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400);
  }
}

/** List MCP resources across configured servers (A-039). */
export async function listMcpResources(
  root = lockedRepo().path,
): Promise<Array<{ server: string; uri: string; name: string; mimeType?: string }>> {
  const servers = loadMcpServerConfigs(root);
  const out: Array<{ server: string; uri: string; name: string; mimeType?: string }> = [];
  for (const s of servers) {
    try {
      const res = (await rpcMcpServer(s, "resources/list", {})) as {
        resources?: Array<{ uri?: string; name?: string; mimeType?: string }>;
      };
      for (const r of res?.resources ?? []) {
        if (r.uri) {
          out.push({
            server: s.name,
            uri: r.uri,
            name: r.name || r.uri,
            ...(r.mimeType ? { mimeType: r.mimeType } : {}),
          });
        }
      }
    } catch {
      /* server may not support resources */
    }
  }
  return out;
}

/** Read a single MCP resource URI from a configured server (A-039). */
export async function readMcpResource(
  serverName: string,
  uri: string,
  root = lockedRepo().path,
): Promise<string> {
  const cfg = loadMcpServerConfigs(root).find((s) => s.name === serverName);
  if (!cfg) return `Rejected: MCP server "${serverName}" not found.`;
  try {
    const res = (await rpcMcpServer(cfg, "resources/read", { uri })) as {
      contents?: Array<{ text?: string; blob?: string }>;
    };
    return (res?.contents ?? [])
      .map((c) => c.text ?? (c.blob ? `[binary ${c.blob.length} base64 chars]` : ""))
      .join("\n")
      .slice(0, 12_000);
  } catch (err) {
    return `MCP resource read failed: ${err instanceof Error ? err.message : String(err)}`.slice(
      0,
      400,
    );
  }
}

/** List MCP prompts across configured servers (A-039). */
export async function listMcpPrompts(
  root = lockedRepo().path,
): Promise<Array<{ server: string; name: string; description?: string }>> {
  const servers = loadMcpServerConfigs(root);
  const out: Array<{ server: string; name: string; description?: string }> = [];
  for (const s of servers) {
    try {
      const res = (await rpcMcpServer(s, "prompts/list", {})) as {
        prompts?: Array<{ name?: string; description?: string }>;
      };
      for (const p of res?.prompts ?? []) {
        if (p.name) {
          out.push({
            server: s.name,
            name: p.name,
            ...(p.description ? { description: p.description } : {}),
          });
        }
      }
    } catch {
      /* server may not support prompts */
    }
  }
  return out;
}

/** Retrieve a named MCP prompt template from a configured server (A-039). */
export async function getMcpPrompt(
  serverName: string,
  promptName: string,
  args: Record<string, string> = {},
  root = lockedRepo().path,
): Promise<string> {
  const cfg = loadMcpServerConfigs(root).find((s) => s.name === serverName);
  if (!cfg) return `Rejected: MCP server "${serverName}" not found.`;
  try {
    const res = (await rpcMcpServer(cfg, "prompts/get", { name: promptName, arguments: args })) as {
      messages?: Array<{ role?: string; content?: { text?: string } | string }>;
    };
    return (res?.messages ?? [])
      .map((m) => {
        const txt = typeof m.content === "string" ? m.content : m.content?.text || "";
        return `${m.role || "user"}: ${txt}`;
      })
      .join("\n\n")
      .slice(0, 12_000);
  } catch (err) {
    return `MCP prompt failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400);
  }
}

/** Discover native OpenAI/LiteLLM function-tool schemas from configured MCP servers (A-039). */
export async function discoverMcpToolDefinitions(root = lockedRepo().path): Promise<
  Array<{
    type: "function";
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }>
> {
  const servers = loadMcpServerConfigs(root);
  const defs: Array<{
    type: "function";
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }> = [];
  for (const s of servers) {
    try {
      const res = (await rpcMcpServer(s, "tools/list", {})) as {
        tools?: Array<{
          name?: string;
          description?: string;
          inputSchema?: Record<string, unknown>;
        }>;
      };
      for (const t of res?.tools ?? []) {
        if (!t.name) continue;
        defs.push({
          type: "function",
          function: {
            name: `mcp__${s.name}__${t.name}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64),
            description: (t.description || `MCP tool ${t.name} on ${s.name}`).slice(0, 400),
            parameters: t.inputSchema ?? { type: "object", properties: {} },
          },
        });
      }
    } catch {
      /* skip unreachable server */
    }
  }
  return defs;
}
