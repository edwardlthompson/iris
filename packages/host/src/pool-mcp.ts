import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { lockedRepo } from "./workspace-lock.js";

export type McpServerConfig = {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
};

/** Load stdio MCP server configs from `<repo>/.cursor/mcp.json` and `~/.iris/mcp.json`. */
export function loadMcpServerConfigs(root = lockedRepo().path): McpServerConfig[] {
  const irisDir = process.env.IRIS_HOME || join(homedir(), ".iris");
  const files = [join(resolve(root), ".cursor", "mcp.json"), join(irisDir, "mcp.json")];
  const byName = new Map<string, McpServerConfig>();
  for (const file of files) {
    if (!existsSync(file)) continue;
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as {
        mcpServers?: Record<
          string,
          { command?: string; args?: string[]; env?: Record<string, string> }
        >;
      };
      for (const [name, cfg] of Object.entries(raw.mcpServers || {})) {
        if (!cfg?.command) continue;
        byName.set(name, {
          name,
          command: cfg.command,
          args: Array.isArray(cfg.args) ? cfg.args : [],
          ...(cfg.env ? { env: cfg.env } : {}),
        });
      }
    } catch {
      /* ignore invalid json */
    }
  }
  return [...byName.values()];
}

/** Run a single JSON-RPC 2.0 MCP stdio request (`tools/list` or `tools/call`) with a 15s timeout. */
async function rpcMcpServer(
  cfg: McpServerConfig,
  method: string,
  params: Record<string, unknown>,
): Promise<unknown> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cfg.command, cfg.args, {
      windowsHide: true,
      shell: process.platform === "win32" && !cfg.command.toLowerCase().endsWith(".exe"),
      env: { ...process.env, ...(cfg.env || {}) },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let buf = "";
    let settled = false;
    const finish = (err: Error | null, value?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      if (err) rejectPromise(err);
      else resolvePromise(value);
    };
    const timer = setTimeout(() => finish(new Error(`MCP server "${cfg.name}" timed out`)), 15_000);
    const send = (msg: object) => child.stdin.write(`${JSON.stringify(msg)}\n`);
    child.stdout.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      for (const line of buf.split(/\r?\n/)) {
        if (!line.trim().startsWith("{")) continue;
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            result?: unknown;
            error?: { message?: string };
          };
          if (msg.id === 2) {
            if (msg.error) finish(new Error(msg.error.message || "MCP error"));
            else finish(null, msg.result);
          }
        } catch {
          /* partial line */
        }
      }
    });
    child.on("error", (e) => finish(e));
    child.on("close", () => finish(new Error(`MCP server "${cfg.name}" closed without response`)));
    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "iris", version: "0.5.1" },
      },
    });
    send({ jsonrpc: "2.0", method: "notifications/initialized", params: {} });
    send({ jsonrpc: "2.0", id: 2, method, params });
  });
}

/** List configured MCP servers and their available tools. */
export async function listMcpTools(root = lockedRepo().path): Promise<string> {
  const servers = loadMcpServerConfigs(root);
  if (!servers.length) return "No MCP servers configured in .cursor/mcp.json or ~/.iris/mcp.json.";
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

/** Invoke a tool on a configured MCP server by name. */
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
