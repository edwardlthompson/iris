import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { agyAcpVersionWarning, agyVersionWarning } from "@iris/usage";
import { irisHome } from "./iris-home.js";

const ROOT = join(import.meta.dirname, "..", "..", "..");

/** The installed Antigravity CLI's version output, or "" when agy cannot run. Waits at most five seconds. */
function agyVersionText(): string {
  try {
    const isWin = process.platform === "win32";
    const res = spawnSync(
      isWin ? "cmd.exe" : "agy",
      isWin ? ["/d", "/c", "agy", "--version"] : ["--version"],
      {
        encoding: "utf8",
        timeout: 5_000,
        windowsHide: true,
      },
    );
    return res.status === 0 ? String(res.stdout) : "";
  } catch {
    return "";
  }
}

function ps1(name: string): string {
  return join(ROOT, "packaging", "windows", name);
}

function launch(file: string, args: string[]): void {
  spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file, ...args], {
    detached: true,
    windowsHide: true,
    stdio: "ignore",
  }).unref();
}

/** Start or install the tool a leg needs. Returns a short status for the phone. */
export function setupLeg(id: string): string {
  if (id === "cursor") {
    const script = ps1("start-cursor.ps1");
    if (!existsSync(script)) return "start-cursor.ps1 is missing";
    launch(script, []);
    return "Restarting Cursor on port 9222";
  }
  if (id === "antigravity") {
    const script = ps1("start-antigravity.ps1");
    if (!existsSync(script)) return "start-antigravity.ps1 is missing";
    launch(script, []);
    const status = "Restarting Antigravity on port 9000";
    const version = agyVersionText();
    const warning = agyVersionWarning(version) ?? agyAcpVersionWarning(version);
    return warning ? `${status}. ${warning}` : status;
  }
  if (id === "claude") {
    const claude = join(process.env.LOCALAPPDATA ?? "", "CursorRemoteLite", "node", "claude.cmd");
    const cmd = existsSync(claude) ? claude : "claude";
    spawn(cmd, ["auth", "login", "--claudeai"], {
      detached: true,
      windowsHide: false,
      shell: true,
      stdio: "ignore",
    }).unref();
    return "Opening Claude subscription login. Free plan uses cloud models.";
  }
  if (id === "codex") {
    spawn("npm", ["install", "-g", "@openai/codex"], {
      detached: true,
      windowsHide: true,
      shell: true,
      stdio: "ignore",
    }).unref();
    return "Installing the Codex CLI. Sign in when it finishes. https://github.com/openai/codex";
  }
  if (id === "pool") {
    const cfg = join(irisHome(), "litellm-config.yaml");
    const script = ps1("start-litellm.ps1");
    if (existsSync(cfg) && existsSync(script)) {
      launch(script, []);
      return "Starting LiteLLM pool on 127.0.0.1:4000";
    }
    return "Run packaging/windows/setup-litellm-pool.ps1 to configure Venice + Iris-Pool.";
  }
  return "LiteLLM is opt-in. Run setup-litellm-pool.ps1. https://docs.litellm.ai/";
}
