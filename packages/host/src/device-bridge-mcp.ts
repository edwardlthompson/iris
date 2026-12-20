/**
 * The device_action MCP server for the Claude route. Claude Code starts it over stdio (see device-bridge.ts).
 * A tool call writes one request file into the run's folder and waits for the host's answer file, so every
 * device action goes through the host's own device path. Nothing here talks to a device directly.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { DEVICE_ACTIONS, DEVICE_TARGETS, parseDeviceRequest } from "./device-bridge-core.js";

const SERVER_NAME = "iris_device";
const SERVER_VERSION = "1.0.0";
const DEFAULT_PROTOCOL = "2024-11-05";
/** The host gives a device 6 s to answer. This leaves room for it to reply. */
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_POLL_MS = 100;

export type McpOptions = { dir?: string | undefined; timeoutMs?: number; pollMs?: number };

/** A JSON-RPC reply, or null for a notification (which gets no reply). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type McpReply = any;

type Rpc = { id?: unknown; method?: unknown; params?: unknown };
type CallParams = { name?: unknown; arguments?: unknown };
type Answer = { ok?: unknown; data?: unknown; error?: unknown };

const TOOL = {
  name: "device_action",
  description:
    "Remotely control the user's connected Desktop or Android device without screenshots. Start with node_capabilities to see which node answers. Use ui_snapshot to read its UI, then ui_click, ui_fill or ui_extract with a CSS selector. open_url opens an http or https address. target picks the node: desktop, android or any.",
  inputSchema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: [...DEVICE_ACTIONS],
        description: "What to do on the device.",
      },
      target: {
        type: "string",
        enum: [...DEVICE_TARGETS],
        description: "Which node answers: desktop, android or any.",
      },
      selector: {
        type: "string",
        description: "CSS selector, for ui_click, ui_fill and ui_extract.",
      },
      text: { type: "string", description: "Text to type for ui_fill, or the body for notify." },
      url: { type: "string", description: "An http or https address, for open_url." },
    },
    required: ["action"],
  },
};

/** Handles one JSON-RPC message from Claude. Returns the reply, or null when none is due. */
export async function handleMcpMessage(msg: unknown, opts: McpOptions = {}): Promise<McpReply> {
  const rpc = (msg ?? {}) as Rpc;
  // A message without an id is a notification, and gets no reply.
  if (rpc.id === undefined) return null;
  const id = rpc.id;
  if (typeof rpc.method !== "string") return rpcError(id, -32600, "Invalid Request");
  switch (rpc.method) {
    case "initialize": {
      const params = (rpc.params ?? {}) as { protocolVersion?: unknown };
      const version =
        typeof params.protocolVersion === "string" ? params.protocolVersion : DEFAULT_PROTOCOL;
      return rpcResult(id, {
        protocolVersion: version,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: [TOOL] });
    case "tools/call":
      return rpcResult(id, await callTool((rpc.params ?? {}) as CallParams, opts));
    default:
      return rpcError(id, -32601, `Method not found: ${rpc.method}`);
  }
}

async function callTool(params: CallParams, opts: McpOptions): Promise<Record<string, unknown>> {
  if (params.name !== "device_action") {
    return toolText(`Unknown tool: ${String(params.name)}`, true);
  }
  const parsed = parseDeviceRequest(params.arguments);
  if (!parsed.ok) return toolText(parsed.error, true);
  const dir = opts.dir ?? process.env.IRIS_DEVICE_BRIDGE_DIR;
  if (!dir) return toolText("The device bridge is not set up for this run.", true);

  const id = randomUUID();
  const req = join(dir, `req-${id}.json`);
  const res = join(dir, `res-${id}.json`);
  const tmp = join(dir, `req-${id}.tmp`);
  writeFileSync(tmp, JSON.stringify(parsed.input));
  renameSync(tmp, req);

  const deadline = Date.now() + (opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    for (;;) {
      const answer = readAnswer(res);
      if (answer) return answerText(answer);
      if (Date.now() >= deadline) {
        return toolText("The Iris host did not answer the device request in time.", true);
      }
      await sleep(opts.pollMs ?? DEFAULT_POLL_MS);
    }
  } finally {
    removeQuietly(req);
    removeQuietly(res);
  }
}

function readAnswer(path: string): Answer | null {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Answer;
  } catch {
    return null;
  }
}

function answerText(answer: Answer): Record<string, unknown> {
  if (answer.ok === true) {
    return toolText(typeof answer.data === "string" && answer.data ? answer.data : "Done", false);
  }
  const why = typeof answer.error === "string" && answer.error ? answer.error : "unavailable";
  return toolText(`Device action failed: ${why}`, true);
}

function toolText(text: string, isError: boolean): Record<string, unknown> {
  return { content: [{ type: "text", text }], isError };
}

function rpcResult(id: unknown, result: unknown): McpReply {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: unknown, code: number, message: string): McpReply {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function removeQuietly(path: string): void {
  try {
    rmSync(path, { force: true });
  } catch {
    // Best effort.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Serves MCP over stdio: one JSON-RPC message per line, one reply per line. */
export function serveDeviceBridgeMcp(
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): void {
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on("line", (line) => {
    const text = line.trim();
    if (!text) return;
    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      output.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`,
      );
      return;
    }
    handleMcpMessage(msg).then(
      (reply) => {
        if (reply) output.write(`${JSON.stringify(reply)}\n`);
      },
      (err: unknown) => {
        const id = (msg as Rpc | null)?.id;
        if (id === undefined) return;
        const message = err instanceof Error ? err.message : String(err);
        output.write(`${JSON.stringify(rpcError(id, -32603, message))}\n`);
      },
    );
  });
}
