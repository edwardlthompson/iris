import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { irisHome } from "./iris-home.js";
import { jsonObject, readStateFile } from "./state-file.js";

const execFileAsync = promisify(execFile);
const authFile = (): string => join(irisHome(), "github-auth.json");
const GH_WIN_PATH = "C:\\Program Files\\GitHub CLI\\gh.exe";
const CACHE_TTL_MS = 60_000;

export interface GithubAuthStatus {
  authenticated: boolean;
  authLost: boolean;
  login?: string | undefined;
  source?: "env" | "gh" | "iris" | undefined;
  ghInstalled: boolean;
  reason?: string | undefined;
}

interface StoredGithubAuth {
  token?: string | undefined;
  login?: string | undefined;
  hadToken?: boolean | undefined;
  updatedAt?: number | undefined;
}

let cached: { at: number; status: GithubAuthStatus } | null = null;
let hadValidToken = false;

function ghCommand(): string | null {
  if (process.platform === "win32" && existsSync(GH_WIN_PATH)) return GH_WIN_PATH;
  return "gh";
}

function readStored(): StoredGithubAuth {
  // Rule R-02: an unreadable file is kept aside, never treated as empty and written over at the next sign-in.
  return readStateFile<StoredGithubAuth>(authFile(), {}, jsonObject);
}

function writeStored(data: StoredGithubAuth): void {
  mkdirSync(dirname(authFile()), { recursive: true });
  writeFileSync(authFile(), JSON.stringify(data, null, 2), "utf8");
}

export function getGithubAuthEnv(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN?.trim() || readStored().token?.trim();
  return token ? { GITHUB_TOKEN: token, GH_TOKEN: token } : {};
}

async function resolveGhCliToken(): Promise<{ installed: boolean; token?: string | undefined }> {
  const cmd = ghCommand();
  if (!cmd) return { installed: false };
  try {
    const { stdout } = await execFileAsync(cmd, ["auth", "token"], {
      windowsHide: true,
      timeout: 4000,
    });
    const t = stdout.trim();
    return { installed: true, token: t || undefined };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    return { installed: code !== "ENOENT" };
  }
}

async function validateToken(
  token: string,
): Promise<{ ok: boolean; status: number; login?: string | undefined }> {
  try {
    const res = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "iris-host",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = (await res.json()) as { login?: string };
      return { ok: true, status: res.status, login: data.login };
    }
    return { ok: false, status: res.status };
  } catch {
    return { ok: true, status: 0 };
  }
}

export async function probeGithubAuth(opts?: { fresh?: boolean }): Promise<GithubAuthStatus> {
  if (!opts?.fresh && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.status;
  const stored = readStored();
  const envTok = process.env.GITHUB_TOKEN?.trim();
  const gh = await resolveGhCliToken();
  const picked = envTok
    ? { token: envTok, source: "env" as const }
    : stored.token?.trim()
      ? { token: stored.token.trim(), source: "iris" as const }
      : gh.token
        ? { token: gh.token, source: "gh" as const }
        : null;

  let status: GithubAuthStatus;
  if (!picked) {
    const lost = hadValidToken || Boolean(stored.hadToken);
    status = {
      authenticated: false,
      authLost: lost,
      ghInstalled: gh.installed,
      reason: lost
        ? "GitHub authorization expired or was removed."
        : "GitHub is not connected yet.",
    };
  } else {
    const check = await validateToken(picked.token);
    if (check.ok) {
      hadValidToken = true;
      process.env.GITHUB_TOKEN = picked.token;
      status = {
        authenticated: true,
        authLost: false,
        login: check.login ?? stored.login,
        source: picked.source,
        ghInstalled: gh.installed,
      };
    } else {
      status = {
        authenticated: false,
        authLost: true,
        source: picked.source,
        ghInstalled: gh.installed,
        reason: `GitHub token expired or rejected (HTTP ${check.status}). Reauthorize to continue.`,
      };
    }
  }
  cached = { at: Date.now(), status };
  return status;
}

export async function saveGithubToken(
  token: string,
): Promise<{ ok: boolean; error?: string; status?: GithubAuthStatus }> {
  const clean = token.trim();
  if (!clean) return { ok: false, error: "Token is empty." };
  const check = await validateToken(clean);
  if (!check.ok) return { ok: false, error: `GitHub rejected this token (HTTP ${check.status}).` };
  writeStored({ token: clean, login: check.login, hadToken: true, updatedAt: Date.now() });
  process.env.GITHUB_TOKEN = clean;
  if (process.platform === "win32") {
    execFileAsync("setx", ["GITHUB_TOKEN", clean], { windowsHide: true }).catch(() => {});
  }
  cached = null;
  return { ok: true, status: await probeGithubAuth({ fresh: true }) };
}

export async function clearGithubToken(): Promise<GithubAuthStatus> {
  delete process.env.GITHUB_TOKEN;
  try {
    if (existsSync(authFile())) unlinkSync(authFile());
  } catch (err) {
    // A token that stays on disk after sign-out must not be reported as removed, so the failure is raised.
    console.error(
      `[iris] could not remove the saved GitHub token: ${err instanceof Error ? err.message : String(err)}`,
    );
    throw err;
  }
  hadValidToken = false;
  cached = null;
  return probeGithubAuth({ fresh: true });
}

export function startGhWebLogin(
  onProgress: (ev: {
    stage: "starting" | "code" | "done" | "error";
    code?: string | undefined;
    url?: string | undefined;
    error?: string | undefined;
    status?: GithubAuthStatus | undefined;
  }) => void,
): void {
  const cmd = ghCommand();
  if (!cmd) {
    onProgress({ stage: "error", error: "GitHub CLI (gh) is not installed." });
    return;
  }
  onProgress({ stage: "starting" });
  const proc = spawn(
    cmd,
    [
      "auth",
      "login",
      "--web",
      "--git-protocol",
      "https",
      "--hostname",
      "github.com",
      "--skip-ssh-key",
    ],
    {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  let sentCode = false;
  const handleChunk = (chunk: Buffer) => {
    const text = chunk.toString("utf8");
    const codeMatch = text.match(/\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/);
    if (codeMatch && !sentCode) {
      sentCode = true;
      onProgress({ stage: "code", code: codeMatch[1], url: "https://github.com/login/device" });
      try {
        proc.stdin.write("\n");
      } catch (err) {
        console.error(
          `[iris] GitHub sign-in could not confirm the code prompt: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  };
  proc.stdout.on("data", handleChunk);
  proc.stderr.on("data", handleChunk);
  proc.on("error", (err) => onProgress({ stage: "error", error: err.message }));
  proc.on("close", async (exitCode) => {
    if (exitCode !== 0) {
      onProgress({ stage: "error", error: `gh auth login exited with code ${exitCode}.` });
      return;
    }
    cached = null;
    const status = await probeGithubAuth({ fresh: true });
    if (status.authenticated) {
      writeStored({ hadToken: true, login: status.login, updatedAt: Date.now() });
      onProgress({ stage: "done", status });
    } else {
      onProgress({ stage: "error", error: status.reason || "Sign-in did not complete." });
    }
  });
}
