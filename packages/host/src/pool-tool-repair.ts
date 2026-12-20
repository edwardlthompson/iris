import { existsSync, readFileSync } from "node:fs";

/** Other names a model gives the `path` argument of a file tool. */
const PATH_ALIASES = ["file_path", "filepath", "filename", "file"] as const;

/**
 * Repairs common Venice / open-weights tool-call argument quirks
 * (markdown code fences, XML wrappers, trailing commas) into valid JSON.
 */
export function repairToolCallArguments(raw: string): Record<string, unknown> {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return {};
  const candidates: string[] = [trimmed];

  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenceMatch?.[1]) candidates.push(fenceMatch[1].trim());

  const xmlMatch = /<(?:arguments|tool_args|json)>([\s\S]*?)<\/(?:arguments|tool_args|json)>/i.exec(
    trimmed,
  );
  if (xmlMatch?.[1]) candidates.push(xmlMatch[1].trim());

  // Strip stray leading closing braces/commas (e.g. `},{"path":...}` emitted by Gemma).
  const strayLead = trimmed.replace(/^(?:\s*[},]+)+(?=\{)/, "");
  if (strayLead !== trimmed) candidates.push(strayLead);

  for (const c of [...candidates]) {
    const noTrailing = c.replace(/,\s*([}\]])/g, "$1");
    if (noTrailing !== c) candidates.push(noTrailing);
  }

  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        // Models trained on other tool sets send the path as file_path, filename and the like.
        if (typeof record.path !== "string" || record.path.trim() === "") {
          for (const alias of PATH_ALIASES) {
            const value = record[alias];
            if (typeof value === "string" && value.trim() !== "") {
              record.path = value;
              break;
            }
          }
        }
        if (typeof record.path === "string") {
          record.path = record.path.replace(/^[},\s]+/, "");
        }
        return record;
      }
    } catch {
      // try next candidate
    }
  }
  return {};
}

/** True when the text parses as JSON as it stands. */
function isJsonText(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The tool result for a file call that reached the host without a usable `path`, or null when it has one. A model
 * whose call was cut or mangled in transit believes it sent a path, so the result says which fields did arrive (or that
 * the arguments were not JSON at all) instead of leaving it to guess. `raw` is the argument text as the model wrote it.
 */
export function missingPathMessage(
  tool: string,
  args: Record<string, unknown>,
  raw?: string,
): string | null {
  if (String(args.path ?? "").trim()) return null;
  const arrived = Object.keys(args).filter((key) => {
    const value = args[key];
    return value !== undefined && value !== null && String(value) !== "";
  });
  const text = String(raw ?? "").trim();
  const unreadable = arrived.length === 0 && text !== "" && !isJsonText(text);
  const how = unreadable
    ? `the arguments of ${tool} could not be read as JSON, so no path arrived (they began: ${text.slice(0, 80).replace(/\s+/g, " ")})`
    : `${tool} arrived without a "path" (fields that arrived: ${arrived.length ? arrived.join(", ") : "no fields"})`;
  const fallback =
    tool === "edit_file"
      ? " If the call keeps losing its fields, use write_file with the whole file instead."
      : "";
  return `Rejected: ${how}. Send one JSON object with "path" as its own top-level field: a file path relative to the repo root, such as src/main.kt, with nothing in front of it.${fallback}`;
}

/**
 * Returns the nearest matching line range and snippet when `edit_file` target is not found,
 * so the model can fix its target in one step instead of guessing blindly.
 */
export function nearestMatchHint(filePath: string, target: string): string {
  if (!filePath || !target || !existsSync(filePath)) return "";
  let lines: string[];
  try {
    lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  } catch {
    return "";
  }
  const needleLines = target
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (needleLines.length === 0) return "";
  const firstNeedle = needleLines[0]!;
  const tokens = firstNeedle
    .split(/[^A-Za-z0-9_]+/)
    .filter((t) => t.length >= 3)
    .slice(0, 6);

  let bestIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.includes(firstNeedle)) {
      bestIdx = i;
      bestScore = 1000;
      break;
    }
    let score = 0;
    for (const tok of tokens) {
      if (line.includes(tok)) score += tok.length;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  if (bestIdx < 0 || bestScore === 0) return "";
  const start = Math.max(0, bestIdx - 2);
  const end = Math.min(lines.length, bestIdx + Math.max(6, needleLines.length + 2));
  const snippet = lines
    .slice(start, end)
    .map((l, idx) => `${start + idx + 1}: ${l}`)
    .join("\n");
  return `\nNearest match around L${start + 1}-L${end}:\n${snippet}`;
}

/**
 * Formats structured `propose_command` diagnostics with exit code, duration, cwd,
 * last 80 output lines, and recovery hints for common Windows/Node/Git failures.
 */
/** The most of a failed command's output kept in its diagnostic. The runner cuts the whole reply at 6,000. */
const MAX_DIAGNOSTIC_TAIL_CHARS = 4_500;

/** Programs a model reaches for out of habit that cmd.exe does not have. */
const POSIX_PROGRAMS = new Set([
  "tail",
  "head",
  "grep",
  "egrep",
  "sed",
  "awk",
  "wc",
  "cut",
  "uniq",
  "tr",
  "xargs",
  "cat",
  "ls",
  "rm",
  "cp",
  "mv",
  "touch",
  "tee",
  "diff",
  "which",
]);

/** A pager or line filter that follows a pipe. */
const FILTER_AFTER_PIPE =
  /\|\s*(more|findstr|select-object|head|tail|grep|egrep|sort|tee|out-string|wc|cut|sed|awk)\b/i;

export function formatCommandDiagnostic(opts: {
  cmd: string;
  cwd: string;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
}): string {
  const combined = [opts.stdout, opts.stderr].filter(Boolean).join("\n").trim();
  const lines = combined ? combined.split(/\r?\n/) : [];
  let tail = lines.slice(-80).join("\n");
  // Eighty long lines can still be too much for the model, and the reply is cut at its end, where the cause is.
  // Keep the last part, starting at a line.
  if (tail.length > MAX_DIAGNOSTIC_TAIL_CHARS) {
    tail = tail.slice(tail.length - MAX_DIAGNOSTIC_TAIL_CHARS);
    const newline = tail.indexOf("\n");
    if (newline >= 0 && newline < 400) tail = tail.slice(newline + 1);
  }
  const hints: string[] = [];

  if (/EADDRINUSE|address already in use/i.test(combined)) {
    hints.push("HINT: Port in use — stop the owning process or use a free port before retrying.");
  }
  if (/Cannot find module|MODULE_NOT_FOUND|ENOENT.*node_modules/i.test(combined)) {
    hints.push(
      "HINT: Missing dependencies — run `pnpm install` or `npm ci` in the target package.",
    );
  }
  if (/index\.lock/i.test(combined)) {
    hints.push(
      "HINT: Stale `.git/index.lock` — verify no other git process is running, then remove it.",
    );
  }
  const missing = /'([\w.-]+)' is not recognized as an internal or external command/i.exec(
    combined,
  )?.[1];
  if (missing && POSIX_PROGRAMS.has(missing.toLowerCase())) {
    // Commands run in cmd.exe on Windows. A model that pipes to tail, head or grep gets this error three times a turn.
    hints.push(
      `HINT: propose_command runs in cmd.exe on Windows, where '${missing}' is not installed. Drop the pipe: Iris returns the start and the end of long output. Use findstr only for plain ASCII text, and remember that a pipe hides the first command's exit code.`,
    );
  } else if (/is not recognized as|command not found/i.test(combined)) {
    hints.push(
      "HINT: Tool not on PATH or PowerShell syntax issue — check binary path or use `pwsh` quoting.",
    );
  }
  if (!combined) {
    // A pager or filter at the end of a command swallows the first part's error text, so the model sees only
    // "(no output)" and tries the same thing again.
    const filter = FILTER_AFTER_PIPE.exec(opts.cmd)?.[1];
    if (filter) {
      hints.push(
        `HINT: The command printed nothing and exited with ${opts.exitCode}. The filter after '|' ('${filter.toLowerCase()}') drops lines, so it can hide the first part's output or its error. Run the first part alone, without the pipe, to read why it failed.`,
      );
    }
  }

  const header = `[exit=${opts.exitCode} duration=${Math.round(opts.durationMs)}ms cwd=${opts.cwd}]`;
  const hintBlock = hints.length ? `\n${hints.join("\n")}` : "";
  return `${header}\n${tail || "(no output)"}${hintBlock}`;
}

/**
 * Words that make a command look like a check of the agent's edits. `git checkout` is not one, and a bare `tsc`,
 * `pytest`, a linter or a compile is: an agent that ran `npx tsc --noEmit` was told it had verified nothing.
 */
const CHECK_WORDS =
  /typecheck|test|lint|verify|(?<![a-z])check(?!out)|\btsc\b|pytest|eslint|ruff|mypy|clippy|compile|build/i;

/**
 * Whether a finished command counts as the agent having verified its edits. It must look like a check, and it
 * must not have failed. A check that printed nothing behind a pipe filter does not count: the filter's own exit
 * code came back and it hid the check's output, so nothing is known. On the run of 2026-12-18 that case made the
 * host skip its own nudge to verify, and the agent then reported "all systems verified" with no check having run.
 */
export function countsAsVerification(cmd: string, result: string, failed: boolean): boolean {
  if (failed || !CHECK_WORDS.test(cmd)) return false;
  // A command the owner denied, or a policy or hook refused, never ran.
  if (/^(?:Denied|Rejected:|Blocked by)/.test(result)) return false;
  if (result.trim() === "(no output)" && FILTER_AFTER_PIPE.test(cmd)) return false;
  return true;
}

/** The reply when a command is stopped for running too long, with what the model can do about it. */
export function timeoutMessage(timeoutMs: number): string {
  const seconds = Math.round(timeoutMs / 1000);
  return (
    `Command failed: Timed out after ${seconds}s. The command was stopped. If it needs longer, run a smaller part of it ` +
    `(one test, one module) or start it with shell_session (action "start") and read its output with action "read".`
  );
}

export type ParsedTextToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

/**
 * Extracts raw DSML (<｜DSML｜ calls> / <｜DSML｜ invoke>) or <tool_call> blocks
 * emitted as plain text by open-weights models (e.g. DeepSeek V4.x on Venice)
 * into structured OpenAI-style ToolCall objects.
 */
export function parseTextToolCalls(content: string): {
  calls: ParsedTextToolCall[];
  stripped: string;
} {
  if (!content) return { calls: [], stripped: "" };
  const calls: ParsedTextToolCall[] = [];
  let stripped = content;

  const parseInvokes = (xml: string) => {
    const invokeRe =
      /<[｜|]DSML[｜|]\s*invoke\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/[｜|]DSML[｜|]\s*invoke>/gi;
    let m: RegExpExecArray | null;
    while ((m = invokeRe.exec(xml)) !== null) {
      const name = m[1]!.trim();
      const body = m[2] ?? "";
      const params: Record<string, unknown> = {};
      const paramRe =
        /<[｜|]DSML[｜|]\s*parameter\s+name="([^"]+)"(?:\s+string="(true|false)")?[^>]*>([\s\S]*?)<\/[｜|]DSML[｜|]\s*parameter>/gi;
      let pm: RegExpExecArray | null;
      while ((pm = paramRe.exec(body)) !== null) {
        const key = pm[1]!.trim();
        const isString = pm[2];
        const rawVal = pm[3] ?? "";
        if (isString === "false") {
          try {
            params[key] = JSON.parse(rawVal.trim());
          } catch {
            params[key] = rawVal;
          }
        } else {
          params[key] = rawVal;
        }
      }
      calls.push({
        id: `dsml_${calls.length + 1}`,
        type: "function",
        function: { name, arguments: JSON.stringify(params) },
      });
    }
  };

  const dsmlBlockRe = /<[｜|]DSML[｜|]\s*calls>([\s\S]*?)<\/[｜|]DSML[｜|]\s*calls>/gi;
  if (dsmlBlockRe.test(stripped)) {
    dsmlBlockRe.lastIndex = 0;
    stripped = stripped.replace(dsmlBlockRe, (_, inner: string) => {
      parseInvokes(inner);
      return "";
    });
  }
  if (calls.length === 0 && /<[｜|]DSML[｜|]\s*invoke\b/i.test(stripped)) {
    parseInvokes(stripped);
    if (calls.length > 0) {
      stripped = stripped.replace(
        /<[｜|]DSML[｜|]\s*invoke\s+name="[^"]+"[^>]*>[\s\S]*?<\/[｜|]DSML[｜|]\s*invoke>/gi,
        "",
      );
    }
  }

  const tcRe = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  if (tcRe.test(stripped)) {
    tcRe.lastIndex = 0;
    stripped = stripped.replace(tcRe, (full, inner: string) => {
      try {
        const obj = JSON.parse(inner) as { name?: string; arguments?: unknown };
        if (obj?.name) {
          const args =
            typeof obj.arguments === "string" ? obj.arguments : JSON.stringify(obj.arguments ?? {});
          calls.push({
            id: `tc_${calls.length + 1}`,
            type: "function",
            function: { name: String(obj.name), arguments: args },
          });
          return "";
        }
      } catch {
        // leave unparsed block if invalid JSON
      }
      return full;
    });
  }

  return { calls, stripped: stripped.trim() };
}

/** True when text still contains unparsed DSML or <tool_call> markup (including stray closing tags). */
export function hasMalformedTextToolCall(content: string): boolean {
  return /<\/?[｜|]DSML[｜|]|<\/?tool_call>/i.test(content || "");
}

/** Removes stray closing tool-call XML/DSML tags that some models (e.g. MiMo) leak into final text. */
export function stripStrayToolMarkup(content: string): string {
  return (content || "")
    .replace(/<\/tool_call>/gi, "")
    .replace(/<\/[｜|]DSML[｜|][^>]*>/gi, "")
    .trim();
}
