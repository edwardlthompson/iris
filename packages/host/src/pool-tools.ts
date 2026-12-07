import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { lockedRepo } from "./workspace-lock.js";
import { readDiff, readNamedFile } from "./workspace-file.js";

function killPidTree(pid: number): void {
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      }).unref();
    } catch {
      /* ignore */
    }
  } else {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* ignore */
    }
  }
}
export {
  deleteLockedFile,
  editLockedFile,
  grepLockedFiles,
  listLockedFiles,
  resolveLockedPath,
} from "./pool-agent-tools.js";

const execFileAsync = promisify(execFile);

function runChildWithAbort(
  command: string,
  args: string[],
  opts: { cwd: string; shell: boolean; signal?: AbortSignal | undefined; timeoutMs?: number },
): Promise<string> {
  return new Promise((resolvePromise) => {
    if (opts.signal?.aborted) {
      resolvePromise("Command failed: Stopped by user.");
      return;
    }
    const child = spawn(command, args, {
      cwd: opts.cwd,
      shell: opts.shell,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let settled = false;
    const finish = (text: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolvePromise(text);
    };
    const killNow = () => {
      if (child.pid) killPidTree(child.pid);
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
    };
    const onAbort = () => {
      killNow();
      finish("Command failed: Stopped by user.");
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      killNow();
      finish(`Command failed: Timed out after ${Math.round((opts.timeoutMs ?? 120_000) / 1000)}s.`);
    }, opts.timeoutMs ?? 120_000);

    const append = (chunk: Buffer) => {
      if (out.length < 16_000) out += chunk.toString("utf8");
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    child.on("error", (err) => finish(`Command failed: ${err.message}`.slice(0, 4000)));
    child.on("close", (code) => {
      const clean = out.trim();
      if (code === 0) finish(clean.slice(0, 8000) || "(no output)");
      else finish(`Command failed: ${clean || `exit ${code ?? "null"}`}`.slice(0, 4000));
    });
  });
}

const ALLOW = [
  ["git", "status"],
  ["git", "diff"],
  ["pnpm", "test"],
  ["pnpm", "lint"],
] as const;

export type PoolImage = { data: string; type?: string };

export function userContent(prompt: string, images?: PoolImage[]): string | unknown[] {
  const photos = (images || [])
    .filter((img) => img.data && img.data.length < 1_500_000)
    .slice(0, 4);
  if (!photos.length) return prompt;
  return [
    { type: "text", text: prompt },
    ...photos.map((img) => ({
      type: "image_url",
      image_url: { url: `data:${img.type || "image/jpeg"};base64,${img.data}` },
    })),
  ];
}

export function matchCommand(cmd: string): string[] | null {
  const parts = cmd.trim().split(/\s+/);
  const hit = ALLOW.find(
    (row) => row.length === parts.length && row.every((part, i) => part === parts[i]),
  );
  return hit ? [...hit] : null;
}

export function diffPaths(diff: string): string[] | null {
  const paths: string[] = [];
  for (const line of diff.split(/\r?\n/)) {
    const m = /^(?:\+\+\+|---) [ab]\/(.+)$/.exec(line);
    if (!m?.[1] || m[1] === "/dev/null") continue;
    const rel = m[1].replace(/\\/g, "/");
    if (!rel || rel.startsWith("/") || /^[A-Za-z]:/.test(rel) || rel.split("/").includes(".."))
      return null;
    paths.push(rel);
  }
  return paths.length ? paths : null;
}

export async function applyLockedDiff(diff: string, root = lockedRepo().path): Promise<string> {
  const paths = diffPaths(diff);
  if (!paths) return "Rejected: diff paths must stay inside the locked repo.";
  const dir = await mkdtemp(join(tmpdir(), "iris-patch-"));
  const file = join(dir, "change.diff");
  try {
    await writeFile(file, diff);
    await execFileAsync("git", ["apply", "--check", file], { cwd: root, windowsHide: true });
    await execFileAsync("git", ["apply", file], { cwd: root, windowsHide: true });
    return `Applied ${paths.join(", ")}`;
  } catch (err) {
    return `Patch failed: ${err instanceof Error ? err.message : String(err)}. Fix the hunk and call propose_patch once more.`.slice(
      0,
      500,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function runLockedCommand(
  cmd: string,
  root = lockedRepo().path,
  opts?: {
    turbo?: boolean | undefined;
    allowWorktree?: boolean | undefined;
    signal?: AbortSignal | undefined;
  },
): Promise<string> {
  if (!opts?.allowWorktree && resolve(root) !== resolve(lockedRepo().path))
    return "Rejected: command root is not the lock.";
  if (opts?.turbo) {
    const trimmed = cmd.trim();
    if (!trimmed) return "Rejected: empty command.";
    return runChildWithAbort(trimmed, [], { cwd: root, shell: true, signal: opts.signal });
  }
  const argv = matchCommand(cmd);
  if (!argv) return "Rejected: command is not allowlisted.";
  return runChildWithAbort(argv[0]!, argv.slice(1), {
    cwd: root,
    shell: process.platform === "win32",
    signal: opts?.signal,
  });
}

export async function writeLockedFile(
  relPath: string,
  content: string,
  root = lockedRepo().path,
): Promise<string> {
  const clean = String(relPath || "")
    .trim()
    .replace(/\\/g, "/");
  if (
    !clean ||
    clean.startsWith("/") ||
    /^[A-Za-z]:/.test(clean) ||
    clean.split("/").includes("..") ||
    clean === ".git" ||
    clean.startsWith(".git/")
  ) {
    return "Rejected: file path must stay inside the locked repo.";
  }
  const absRoot = resolve(root);
  const absTarget = resolve(absRoot, clean);
  const rel = relative(absRoot, absTarget);
  if (!rel || rel.startsWith("..") || resolve(absRoot, rel) !== absTarget) {
    return "Rejected: file path escapes the locked repo.";
  }
  try {
    await mkdir(dirname(absTarget), { recursive: true });
    await writeFile(absTarget, content, "utf8");
    const lines = content.split(/\r?\n/).length;
    return `Wrote ${clean} (${lines} lines)`;
  } catch (err) {
    return `Write failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
  }
}

export function fileWindow(text: string, startArg?: string, countArg?: string): string {
  const lines = text.split(/\r?\n/);
  const start = Math.min(lines.length, Math.max(1, Number(startArg) || 1));
  const count = Math.min(400, Math.max(1, Number(countArg) || 200));
  const slice = lines.slice(start - 1, start - 1 + count);
  const end = start + slice.length - 1;
  const body = slice.map((line, i) => `${start + i}|${line}`).join("\n");
  const more = end < lines.length ? `\nPass start=${end + 1} to read the next lines.` : "";
  return `${lines.length} lines, showing ${start}-${end}${more}\n${body}`;
}

export async function execPoolTool(
  name: string,
  args: Record<string, string>,
  root = lockedRepo().path,
): Promise<string> {
  if (name === "read_file") {
    const file = await readNamedFile(String(args.path || ""), root);
    return file
      ? `${file.path}\n${fileWindow(file.text, args.start, args.count)}`
      : "File not in the locked repo.";
  }
  if (name === "git_diff") {
    const diff = await readDiff(String(args.path || "."), root);
    return diff || "(no diff)";
  }
  return "Unknown tool.";
}

export const POOL_TOOLS = [
  {
    type: "function",
    function: {
      name: "read_file",
      description:
        "Read a line window from a file in the locked repo. Lines are numbered. Pass start to read further down.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          start: { type: "string" },
          count: { type: "string" },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "git_diff",
      description: "Show the git diff in the locked repo",
      parameters: { type: "object", properties: { path: { type: "string" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_patch",
      description: "Apply a unified diff in the locked repo immediately.",
      parameters: { type: "object", properties: { diff: { type: "string" } }, required: ["diff"] },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description:
        "Replace an exact target snippet in an existing file inside the locked repo with replacement text. Prefer this over propose_patch for targeted edits.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          target: { type: "string" },
          replacement: { type: "string" },
        },
        required: ["path", "target", "replacement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description:
        "Create or overwrite a file in the locked repo with full UTF-8 content (ideal for new files like CODE_REVIEW.md or clean rewrites).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Delete a file inside the locked repo.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description:
        "List files and directories inside the locked repo (skips node_modules, .git, dist, target). Optional path and substring filter.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          pattern: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "grep_search",
      description:
        "Search for an exact text/symbol string across the locked repo using git grep. Returns matching file:line:text lines.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          path: { type: "string" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_command",
      description:
        "Run a shell command in the locked repo (e.g. git status, pnpm typecheck, pnpm lint, pnpm test, python3 scripts/agent-run.py ...). Runs immediately in Turbo mode, or after user approval otherwise.",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "spawn_subagents",
      description:
        "Run up to 4 independent subagents in parallel to inspect, audit, edit, or verify different areas of the repo concurrently. Set worktree=true to isolate each worker in its own temporary git worktree.",
      parameters: {
        type: "object",
        properties: {
          worktree: { type: "boolean" },
          tasks: {
            type: "array",
            items: {
              type: "object",
              properties: {
                role: { type: "string" },
                prompt: { type: "string" },
                model: { type: "string" },
                worktree: { type: "boolean" },
              },
              required: ["role", "prompt"],
            },
          },
        },
        required: ["tasks"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_plan",
      description:
        "Show a live progress checklist in the Iris UI (2-8 short steps with status: pending, in_progress, done, or failed).",
      parameters: {
        type: "object",
        properties: {
          steps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                status: { type: "string", enum: ["pending", "in_progress", "done", "failed"] },
              },
              required: ["title", "status"],
            },
          },
        },
        required: ["steps"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_memory",
      description:
        "Save a durable project preference, architecture rule, or gotcha to cross-agent repo memory so future turns remember it.",
      parameters: {
        type: "object",
        properties: { note: { type: "string" } },
        required: ["note"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the public web for up-to-date library docs, APIs, or error solutions. Returns top titles, URLs, and snippets.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_fetch",
      description:
        "Fetch a public http(s) documentation page and return clean readable text (capped at 12,000 chars).",
      parameters: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_symbol",
      description:
        "Search the repo's symbol index for exported functions, classes, types, or methods by name (faster than raw grep).",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "mcp_list",
      description:
        "List configured MCP servers (from .cursor/mcp.json or ~/.iris/mcp.json) and their available tools.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "mcp_call",
      description: "Call a tool on a configured MCP server by server name and tool name.",
      parameters: {
        type: "object",
        properties: {
          server: { type: "string" },
          tool: { type: "string" },
          arguments: { type: "object" },
        },
        required: ["server", "tool"],
      },
    },
  },
];

/** Safe tool subset for Chat / Grok bots (web lookup, memory, and sandboxed per-bot PC workspace + commands). */
export const CHAT_ONLY_TOOLS = POOL_TOOLS.filter((t) =>
  [
    "web_search",
    "web_fetch",
    "save_memory",
    "list_files",
    "read_file",
    "write_file",
    "edit_file",
    "delete_file",
    "propose_command",
  ].includes(t.function.name),
);
