import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const HARD_DENY_PATTERNS = [
  /\brm\s+-(?:rf|fr)\s+(?:\/|~|\*|\.\.)(?:\s|$)/i,
  /\b(?:mkfs|format\s+[a-z]:|dd\s+if=)/i,
  /\bgit\s+push\s+--force\b.*\b(?:main|master)\b/i,
  /\bdrop\s+(?:database|table)\b/i,
];

export interface PermissionsConfig {
  allow?: string[];
  deny?: string[];
}

export function evaluateCommandPolicy(
  command: string,
  repoRoot: string,
): { decision: "allow" | "ask" | "deny"; reason?: string } {
  const cmd = String(command || "").trim();
  for (const re of HARD_DENY_PATTERNS) {
    if (re.test(cmd)) {
      return { decision: "deny", reason: `Blocked dangerous command matching ${re.source}` };
    }
  }
  const permFile = join(resolve(repoRoot), ".iris", "permissions.json");
  if (existsSync(permFile)) {
    try {
      const cfg = JSON.parse(readFileSync(permFile, "utf8")) as PermissionsConfig;
      for (const pat of cfg.deny || []) {
        if (pat && cmd.toLowerCase().includes(pat.toLowerCase())) {
          return { decision: "deny", reason: `Denied by .iris/permissions.json rule: ${pat}` };
        }
      }
      for (const pat of cfg.allow || []) {
        if (pat && cmd.toLowerCase().startsWith(pat.toLowerCase())) {
          return { decision: "allow" };
        }
      }
    } catch {
      /* ignore malformed permissions.json */
    }
  }
  return { decision: "ask" };
}

export type HookEventName = "PreToolUse" | "PostToolUse" | "Stop";

/** Run optional repo lifecycle hooks from .iris/hooks.json; returns error string if PreToolUse blocks. */
export async function runLifecycleHook(
  event: HookEventName,
  payload: Record<string, unknown>,
  repoRoot: string,
): Promise<{ blocked: boolean; message?: string }> {
  const hooksFile = join(resolve(repoRoot), ".iris", "hooks.json");
  if (!existsSync(hooksFile)) return { blocked: false };
  try {
    const cfg = JSON.parse(readFileSync(hooksFile, "utf8")) as Record<string, string[]>;
    const cmds = Array.isArray(cfg[event]) ? cfg[event] : [];
    for (const cmd of cmds.slice(0, 4)) {
      const shell = process.platform === "win32" ? "powershell.exe" : "sh";
      const args = process.platform === "win32" ? ["-NoProfile", "-Command", cmd] : ["-c", cmd];
      await execFileAsync(shell, args, {
        cwd: resolve(repoRoot),
        windowsHide: true,
        timeout: 5_000,
        env: {
          ...process.env,
          IRIS_HOOK_EVENT: event,
          IRIS_HOOK_PAYLOAD: JSON.stringify(payload).slice(0, 4000),
        },
      });
    }
    return { blocked: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { blocked: event === "PreToolUse", message: msg.slice(0, 300) };
  }
}
