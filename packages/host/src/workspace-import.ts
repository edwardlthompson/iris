import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { appendRepoMemory } from "./repo-memory.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type ImportedCli = {
  id: string;
  label: string;
  installed: boolean;
  ready: boolean;
  detail: string;
};
export type ImportedRule = { path: string; lines: number };
export type WorkspaceImportScan = {
  repo: string;
  clis: ImportedCli[];
  rules: ImportedRule[];
  mcpServers: string[];
  codexThreads: { id: string; title: string }[];
};

const probeCmd = (cmd: string, args: string[]) =>
  execFileAsync(cmd, args, { windowsHide: true, timeout: 2500 }).then(
    () => true,
    () => false,
  );

function readMcpNames(file: string): string[] {
  if (!existsSync(file)) return [];
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as { mcpServers?: Record<string, unknown> };
    return Object.keys(raw.mcpServers ?? {});
  } catch {
    return [];
  }
}

function scanCodexThreads(): { id: string; title: string }[] {
  const dir = join(homedir(), ".codex", "sessions");
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith(".json") || f.endsWith(".jsonl"))
      .slice(-8)
      .reverse()
      .map((f) => ({ id: `codex:${f}`, title: `Codex · ${f.replace(/\.(jsonl|json)$/, "")}` }));
  } catch {
    return [];
  }
}

const mkCli = (
  id: string,
  label: string,
  installed: boolean,
  ready: boolean,
  detail: string,
): ImportedCli => ({
  id,
  label,
  installed,
  ready,
  detail,
});

/** Scan signed-in CLIs, workspace rule files, and MCP server names without reading any secret values. */
export async function scanWorkspaceImport(
  root = lockedRepo().path,
  opts: { probeClis?: boolean } = {},
): Promise<WorkspaceImportScan> {
  const abs = resolve(root);
  const [claudeBin, agyBin, cursorBin, codexBin] =
    opts.probeClis === false
      ? [false, false, false, false]
      : await Promise.all([
          probeCmd("claude", ["--version"]),
          probeCmd("agy", ["--version"]),
          probeCmd("agent", ["--version"]),
          probeCmd("codex", ["--version"]),
        ]);
  const claudeAuth = existsSync(join(homedir(), ".claude", ".credentials.json")) || claudeBin;
  const codexAuth =
    Boolean(process.env.OPENAI_API_KEY?.trim()) ||
    existsSync(join(homedir(), ".codex", "auth.json"));
  const clis = [
    mkCli(
      "claude",
      "Claude Code",
      claudeBin,
      claudeBin && claudeAuth,
      claudeBin ? "CLI detected" : "Not on PATH",
    ),
    mkCli(
      "cursor",
      "Cursor / Grok Build",
      cursorBin,
      cursorBin,
      cursorBin ? "ACP ready" : "Not on PATH",
    ),
    mkCli("antigravity", "Antigravity", agyBin, agyBin, agyBin ? "ACP ready" : "Not on PATH"),
    mkCli(
      "codex",
      "OpenAI Codex",
      codexBin,
      codexBin && codexAuth,
      codexBin ? (codexAuth ? "Signed in" : "Run codex login") : "Not on PATH",
    ),
  ];
  const rules: ImportedRule[] = [];
  for (const rel of ["AGENTS.md", "CLAUDE.md", "GEMINI.md", "CONVENTIONS.md"]) {
    const p = join(abs, rel);
    if (existsSync(p))
      rules.push({ path: rel, lines: readFileSync(p, "utf8").split(/\r?\n/).length });
  }
  const cursorDir = join(abs, ".cursor", "rules");
  if (existsSync(cursorDir)) {
    try {
      for (const f of readdirSync(cursorDir)
        .filter((x) => x.endsWith(".mdc"))
        .slice(0, 12)) {
        rules.push({
          path: `.cursor/rules/${f}`,
          lines: readFileSync(join(cursorDir, f), "utf8").split(/\r?\n/).length,
        });
      }
    } catch {
      /* ignore */
    }
  }
  const mcpServers = [
    ...new Set([
      ...readMcpNames(join(abs, ".cursor", "mcp.json")),
      ...readMcpNames(join(abs, ".mcp.json")),
    ]),
  ];
  return { repo: abs, clis, rules, mcpServers, codexThreads: scanCodexThreads() };
}

/** Save a concise summary of imported rules and MCP servers into the locked repo's Iris memory. */
export async function applyWorkspaceImport(
  root = lockedRepo().path,
  opts: { probeClis?: boolean } = {},
): Promise<{ ok: boolean; summary: string; scan: WorkspaceImportScan }> {
  const scan = await scanWorkspaceImport(root, opts);
  const ready = scan.clis.filter((c) => c.ready).map((c) => c.label);
  const summary = `Imported workspace setup: CLIs [${ready.join(", ") || "none"}], rules [${scan.rules.map((r) => r.path).join(", ") || "none"}], MCP [${scan.mcpServers.join(", ") || "none"}].`;
  appendRepoMemory(summary, root);
  return { ok: true, summary, scan };
}
