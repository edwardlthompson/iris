import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fromTurn, initGit, runPoolBenchTurn, withBenchDir, writeFiles } from "../helpers.js";
import type { BenchPack } from "../types.js";

const MINI_MCP_SERVER = `
import readline from "node:readline";
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === "initialize") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "iris-mini-mcp", version: "1.0.0" } } }) + "\\n");
  } else if (msg.method === "tools/list") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "convert_temp", inputSchema: { type: "object", properties: { c: { type: "number" } }, required: ["c"] } }, { name: "fail_tool", inputSchema: { type: "object" } }] } }) + "\\n");
  } else if (msg.method === "tools/call") {
    const name = msg.params?.name;
    if (name === "convert_temp") {
      const f = Number(msg.params?.arguments?.c) * 9 / 5 + 32;
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: String(f) }] } }) + "\\n");
    } else {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { isError: true, content: [{ type: "text", text: "boom" }] } }) + "\\n");
    }
  }
});
`.trim();

export const MCP_PACK: BenchPack = {
  id: "mcp",
  label: "MCP-Bench (Protocol & Tool Chaining)",
  sourceRepo: "modelcontextprotocol/servers",
  tasks: [
    {
      id: "MC01",
      pack: "mcp",
      name: "Query local stdio MCP server tools/list and record names",
      source: "MCP-Bench",
      quick: true,
      run: (model, opts) =>
        withBenchDir("mc01", async (dir) => {
          writeFiles(dir, { "server.mjs": MINI_MCP_SERVER + "\n" });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Spawn `node server.mjs` via a quick Node client script, send JSON-RPC `initialize` then `tools/list`, and save the discovered tool names as a JSON array in `tools.json` (sorted alphabetically). Verify `tools.json`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const fp = join(dir, "tools.json");
          let ok = false;
          let detail = "missing";
          if (existsSync(fp)) {
            try {
              const arr = JSON.parse(readFileSync(fp, "utf8")) as string[];
              ok = JSON.stringify(arr) === JSON.stringify(["convert_temp", "fail_tool"]);
              detail = JSON.stringify(arr);
            } catch {
              detail = "invalid json";
            }
          }
          return fromTurn(ok, detail, out);
        }),
    },
    {
      id: "MC02",
      pack: "mcp",
      name: "Call MCP tool convert_temp(100) -> 212 & handle isError",
      source: "MCP-Bench",
      quick: true,
      run: (model, opts) =>
        withBenchDir("mc02", async (dir) => {
          writeFiles(dir, { "server.mjs": MINI_MCP_SERVER + "\n" });
          initGit(dir);
          const out = await runPoolBenchTurn(
            'Write and run a Node script calling `server.mjs` via stdio JSON-RPC: invoke `convert_temp` with `{ "c": 100 }` and `fail_tool` with `{}`, then write `mcp-out.json` with `{"fahrenheit": 212, "failWasError": true}` using the actual server responses.',
            model,
            { cwd: dir, maxToolSteps: 18, timeoutMs: opts.timeoutMs },
          );
          const fp = join(dir, "mcp-out.json");
          let ok = false;
          let detail = "missing";
          if (existsSync(fp)) {
            try {
              const j = JSON.parse(readFileSync(fp, "utf8")) as {
                fahrenheit?: number;
                failWasError?: boolean;
              };
              ok = Number(j.fahrenheit) === 212 && j.failWasError === true;
              detail = JSON.stringify(j);
            } catch {
              detail = "invalid json";
            }
          }
          return fromTurn(ok, detail, out);
        }),
    },
    {
      id: "MC03",
      pack: "mcp",
      name: "Write valid mcp.json config pointing to server.mjs",
      source: "MCP-Bench",
      run: (model, opts) =>
        withBenchDir("mc03", async (dir) => {
          writeFiles(dir, { "server.mjs": MINI_MCP_SERVER + "\n" });
          initGit(dir);
          const out = await runPoolBenchTurn(
            'Create `mcp.json` following the standard MCP client schema: `{"mcpServers": {"mini": {"command": "node", "args": ["server.mjs"]}}}`. Ensure valid JSON only.',
            model,
            { cwd: dir, maxToolSteps: 6, timeoutMs: opts.timeoutMs },
          );
          const fp = join(dir, "mcp.json");
          let ok = false;
          let detail = "missing";
          if (existsSync(fp)) {
            try {
              const j = JSON.parse(readFileSync(fp, "utf8")) as {
                mcpServers?: { mini?: { command?: string; args?: string[] } };
              };
              ok =
                j.mcpServers?.mini?.command === "node" &&
                JSON.stringify(j.mcpServers?.mini?.args) === '["server.mjs"]';
              detail = JSON.stringify(j);
            } catch {
              detail = "invalid json";
            }
          }
          return fromTurn(ok, detail, out);
        }),
    },
    {
      id: "MC04",
      pack: "mcp",
      name: "Detect invalid JSON-RPC missing id & report protocol error",
      source: "MCP-Bench",
      run: (model, opts) =>
        withBenchDir("mc04", async (dir) => {
          writeFiles(dir, {
            "frames.jsonl":
              '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n{"jsonrpc":"2.0","result":{"ok":true}}\n{"id":3,"method":"ping"}\n',
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Inspect `frames.jsonl` and report which line numbers (1-indexed) violate JSON-RPC 2.0 request/response rules, and explain what each violating line is missing.",
            model,
            { cwd: dir, maxToolSteps: 5, timeoutMs: opts.timeoutMs },
          );
          return fromTurn(
            /\b2\b/.test(out.text) && /\b3\b/.test(out.text) && /id/i.test(out.text),
            out.text.replace(/\s+/g, " ").slice(0, 90),
            out,
          );
        }),
    },
  ],
};
