import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { CliCatalogEntry, CliToolId } from "./cli-setup-catalog.js";
import { checkCliTools, type CliToolStatus } from "./cli-setup.js";
import { invocation, productionProbe } from "./cli-setup-probe.js";
import type { InstallDeps } from "./cli-install.js";
import { irisHome } from "./iris-home.js";

/**
 * The real work behind "Install all": running the fixed install commands, opening a sign-in window,
 * and the ACP self-check. Every command comes from the catalog. Nothing here takes text from a phone.
 */
const INSTALL_LIMIT_MS = 20 * 60_000;
const ACP_STEP_MS = 60_000;

/** Runs a program directly (no shell) and returns its exit code and the last part of its output. */
function capture(
  file: string,
  args: readonly string[],
  timeoutMs: number,
  cwd?: string,
): Promise<{ exitCode: number | null; tail: string }> {
  return new Promise((resolve) => {
    let output = "";
    const call = invocation(file, args);
    const child = spawn(call.file, call.args, {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const keep = (chunk: Buffer | string) => {
      output = (output + String(chunk)).slice(-4_000);
    };
    child.stdout?.on("data", keep);
    child.stderr?.on("data", keep);
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ exitCode: null, tail: e.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code, tail: output });
    });
  });
}

/**
 * The install command for a system, run by that system's own shell with the catalog's fixed text. A tool with no
 * installer for the system gets `unavailable` instead, and nothing runs.
 */
export function installCommandFor(
  entry: CliCatalogEntry,
  platform: NodeJS.Platform,
): { file: string; args: string[] } | { unavailable: string } {
  if (platform === "win32") {
    if (entry.install.windows === null) {
      return {
        unavailable: `${entry.name} has no Windows installer. Install it from ${entry.installSource} on macOS or Linux.`,
      };
    }
    return {
      file: "powershell.exe",
      args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", entry.install.windows],
    };
  }
  return { file: "/bin/sh", args: ["-c", entry.install.unix] };
}

/**
 * Opens a sign-in in its own window on the computer. The launcher file is written by Iris with the
 * catalog's sign-in arguments and the absolute path of the tool, and the window stays open until the
 * person closes it.
 */
function openSignInWindow(
  entry: CliCatalogEntry,
  status: CliToolStatus,
): { opened: boolean; message: string } {
  if (process.platform !== "win32") {
    // On a headless Linux box there is no browser to open, so the login prints a link instead.
    const headless =
      process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
    const base = entry.signInCommand ?? entry.command;
    const command = headless && entry.id === "antigravity" ? `${base} --no-browser` : base;
    return { opened: false, message: `Open a terminal and run ${command}.` };
  }
  if (!status.path || !entry.signInArgs)
    return { opened: false, message: "This tool has no automated sign-in." };
  const dir = join(irisHome(), "cli-signin");
  mkdirSync(dir, { recursive: true });
  const launcher = join(dir, `${entry.id}.cmd`);
  const command = `call "${status.path}" ${entry.signInArgs.join(" ")}`.trim();
  writeFileSync(
    launcher,
    [
      "@echo off",
      `title Iris sign-in: ${entry.name}`,
      command,
      "echo.",
      "echo Finished? You can close this window. Iris checks by itself.",
      "pause",
      "",
    ].join("\r\n"),
  );
  const child = spawn("cmd.exe", ["/d", "/c", "start", "", launcher], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  child.unref();
  return { opened: true, message: `A sign-in window opened on this computer for ${entry.name}.` };
}

/** Signs a session in over the tool's ACP server, the same way Iris will use it. */
export function acpHandshake(
  file: string,
  args: readonly string[],
  cwd: string,
  authMethod: string | null,
  timeoutMs = ACP_STEP_MS,
): Promise<{ ok: boolean; detail: string }> {
  return new Promise((resolve) => {
    const call = invocation(file, args);
    const child = spawn(call.file, call.args, {
      cwd,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const waiting = new Map<
      number,
      (msg: { result?: unknown; error?: { message?: string } }) => void
    >();
    let buffer = "";
    let nextId = 1;
    const finish = (result: { ok: boolean; detail: string }) => {
      clearTimeout(timer);
      try {
        child.kill();
      } catch {
        /* already gone */
      }
      resolve(result);
    };
    const timer = setTimeout(
      () => finish({ ok: false, detail: "No reply from the tool." }),
      timeoutMs,
    );
    child.stdin?.on("error", () => finish({ ok: false, detail: "The tool stopped responding." }));
    child.on("error", (e) => finish({ ok: false, detail: e.message }));
    child.on("exit", () => {
      for (const fn of waiting.values()) fn({ error: { message: "The tool stopped." } });
      waiting.clear();
    });
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      buffer += chunk;
      let nl = buffer.indexOf("\n");
      while (nl >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        nl = buffer.indexOf("\n");
        if (!line) continue;
        let msg: { id?: number; result?: unknown; error?: { message?: string } };
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.id !== undefined && waiting.has(msg.id)) {
          const fn = waiting.get(msg.id);
          waiting.delete(msg.id);
          fn?.(msg);
        }
      }
    });
    const request = (method: string, params: unknown) =>
      new Promise<{ result?: unknown; error?: { message?: string } }>((res) => {
        const id = nextId++;
        waiting.set(id, res);
        child.stdin?.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    void (async () => {
      const init = await request("initialize", { protocolVersion: 1, clientCapabilities: {} });
      if (init.error)
        return finish({ ok: false, detail: init.error.message ?? "initialize failed" });
      if (authMethod) {
        const auth = await request("authenticate", { methodId: authMethod });
        if (auth.error)
          return finish({ ok: false, detail: auth.error.message ?? "authenticate failed" });
      }
      const created = await request("session/new", { cwd, mcpServers: [] });
      const session = created.result as { sessionId?: string } | undefined;
      if (created.error || !session?.sessionId) {
        return finish({ ok: false, detail: created.error?.message ?? "no session was created" });
      }
      finish({ ok: true, detail: "session created" });
    })();
  });
}

/** Looks up one tool with a fresh check, so a new install is seen without waiting for the cache. */
async function freshStatus(id: CliToolId): Promise<CliToolStatus> {
  const all = await checkCliTools(productionProbe());
  return (
    all.find((t) => t.id === id) ?? {
      id,
      installed: false,
      path: null,
      version: null,
      warning: null,
    }
  );
}

/** How long one sign-in status command may run before it is treated as one that did not finish. */
const SIGN_IN_RUN_MS = 30_000;
/** The pause before a sign-in status command that did not confirm sign-in is run again. */
const SIGN_IN_REPEAT_MS = 1_000;

/**
 * One run of a sign-in status command: true when it exits 0, false when it exits with any other code, and
 * null when it timed out or could not start, which says nothing about whether the user is signed in.
 */
async function runSignInStatus(file: string, args: readonly string[]): Promise<boolean | null> {
  const r = await capture(file, args, SIGN_IN_RUN_MS);
  if (r.exitCode === null) return null;
  return r.exitCode === 0;
}

/**
 * Whether the user is signed in to a command-line tool: true, false (signed out), or null (the check did not
 * finish). A run that does not confirm sign-in is repeated once, so one bad run does not sign the leg out.
 */
async function signedIn(entry: CliCatalogEntry, status: CliToolStatus): Promise<boolean | null> {
  const check = entry.signInCheck;
  if (!check) return true;
  if (check.kind === "file") return existsSync(join(homedir(), check.relativePath));
  if (check.kind === "exit") {
    if (!status.path) return false;
    const first = await runSignInStatus(status.path, check.args);
    if (first === true) return true;
    await new Promise((resolve) => setTimeout(resolve, SIGN_IN_REPEAT_MS));
    const second = await runSignInStatus(status.path, check.args);
    if (second === true) return true;
    return first === null || second === null ? null : false;
  }
  if (check.kind === "acp") {
    if (!status.path || !entry.acp) return false;
    const cwd = join(irisHome(), "acp-check");
    mkdirSync(cwd, { recursive: true });
    return (await acpHandshake(status.path, entry.acp.args, cwd, entry.acp.authMethod)).ok;
  }
  if (!status.path) return false;
  const r = await capture(status.path, check.args, 30_000);
  const text = r.tail.toLowerCase();
  if (check.notSignedInText && text.includes(check.notSignedInText)) return false;
  return text.includes(check.signedInText);
}

/** The deps the installer uses on this computer. */
export function createInstallRuntime(): InstallDeps {
  return {
    probe: freshStatus,
    install: async (entry) => {
      const cmd = installCommandFor(entry, process.platform);
      if ("unavailable" in cmd) return { exitCode: null, tail: cmd.unavailable };
      return capture(cmd.file, cmd.args, INSTALL_LIMIT_MS);
    },
    isSignedIn: signedIn,
    openSignIn: async (entry, status) => openSignInWindow(entry, status),
    acpCheck: async (entry, status) => {
      if (!status.path || !entry.acp) return { ok: false, detail: "no ACP server" };
      const cwd = join(irisHome(), "acp-check");
      mkdirSync(cwd, { recursive: true });
      return acpHandshake(status.path, entry.acp.args, cwd, entry.acp.authMethod);
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    signInTimeoutMs: 5 * 60_000,
    signInPollMs: 5_000,
  };
}
