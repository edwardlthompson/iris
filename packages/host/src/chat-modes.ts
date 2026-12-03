/**
 * Unified 6-mode prompt pipeline for Iris Chat:
 * agent | plan | ask | debug | review | sandbox
 */
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { PLAN_MODE_PREFIX } from "./plan-mode.js";

const execFileAsync = promisify(execFile);

export type ChatMode = "agent" | "plan" | "ask" | "debug" | "review" | "sandbox";

export const VALID_CHAT_MODES: readonly ChatMode[] = [
  "agent",
  "plan",
  "ask",
  "debug",
  "review",
  "sandbox",
];

export function normalizeChatMode(raw?: string, planMode?: boolean): ChatMode {
  if (raw && (VALID_CHAT_MODES as readonly string[]).includes(raw)) return raw as ChatMode;
  if (planMode) return "plan";
  return "agent";
}

const ASK_PREFIX = [
  "[IRIS ASK MODE — READ-ONLY Q&A]",
  "Do NOT edit files, do NOT create files, and do NOT run mutating commands.",
  "Answer the user's question clearly, concisely, and directly using existing knowledge or read-only inspection.",
  "---",
].join("\n");

const DEBUG_PREFIX = [
  "[IRIS DEBUG MODE — HYPOTHESIS-FIRST BUG HUNT]",
  "Follow a strict 3-step debugging protocol:",
  "1. Inspect the relevant error, logs, and code paths before changing anything.",
  "2. Present 2-3 ranked root-cause hypotheses with concrete evidence.",
  "3. Verify the top hypothesis with a targeted check/repro, and ONLY apply a minimal fix once the root cause is confirmed.",
  "---",
].join("\n");

const REVIEW_PREFIX = [
  "[IRIS REVIEW MODE — READ-ONLY CODE & DIFF AUDIT]",
  "Do NOT edit files or run mutating commands. Audit the code/diff for bugs, regressions, security issues, and missing tests.",
  "Group findings clearly by severity: **Critical**, **Warning**, and **Nit**, citing exact file paths and concise fix recommendations.",
  "---",
].join("\n");

const SANDBOX_PREFIX = [
  "[IRIS SANDBOX MODE — ISOLATED GIT WORKTREE]",
  "You are running inside an isolated temporary git worktree branched from HEAD.",
  "Your edits will NOT touch the user's main working tree until they review your diff and tap Apply.",
  "Prototype, refactor, and verify freely, then summarize what changed and any tests you ran.",
  "---",
].join("\n");

async function readLiveDiffContext(repoRoot: string): Promise<string> {
  try {
    const [{ stdout: status }, { stdout: diff }] = await Promise.all([
      execFileAsync("git", ["status", "--short"], {
        cwd: repoRoot,
        windowsHide: true,
        timeout: 6000,
      }).catch(() => ({ stdout: "" })),
      execFileAsync("git", ["diff", "--no-color"], {
        cwd: repoRoot,
        windowsHide: true,
        timeout: 8000,
        maxBuffer: 1_000_000,
      }).catch(() => ({ stdout: "" })),
    ]);
    const st = status.trim();
    const df = diff.trim().slice(0, 10_000);
    if (!st && !df) return "";
    return `\n\n[CURRENT REPO CHANGES]\nStatus:\n${st || "(clean)"}\n\nDiff (truncated to 10KB):\n\`\`\`diff\n${df || "(no unstaged diff)"}\n\`\`\``;
  } catch {
    return "";
  }
}

export type PreparedModePrompt = {
  mode: ChatMode;
  prompt: string;
  readOnly: boolean;
  preferSavings: boolean;
  useSandbox: boolean;
};

export async function prepareModePrompt(
  mode: ChatMode,
  text: string,
  repoRoot: string,
): Promise<PreparedModePrompt> {
  const clean = text.trim();
  if (mode === "plan") {
    return {
      mode,
      prompt: `${PLAN_MODE_PREFIX}\n${clean}`,
      readOnly: true,
      preferSavings: false,
      useSandbox: false,
    };
  }
  if (mode === "ask") {
    return {
      mode,
      prompt: `${ASK_PREFIX}\n${clean}`,
      readOnly: true,
      preferSavings: true,
      useSandbox: false,
    };
  }
  if (mode === "debug") {
    return {
      mode,
      prompt: `${DEBUG_PREFIX}\n${clean}`,
      readOnly: false,
      preferSavings: false,
      useSandbox: false,
    };
  }
  if (mode === "review") {
    const diffCtx = await readLiveDiffContext(repoRoot);
    return {
      mode,
      prompt: `${REVIEW_PREFIX}\n${clean}${diffCtx}`,
      readOnly: true,
      preferSavings: false,
      useSandbox: false,
    };
  }
  if (mode === "sandbox") {
    return {
      mode,
      prompt: `${SANDBOX_PREFIX}\n${clean}`,
      readOnly: false,
      preferSavings: false,
      useSandbox: true,
    };
  }
  return {
    mode: "agent",
    prompt: clean,
    readOnly: false,
    preferSavings: false,
    useSandbox: false,
  };
}

export type SandboxPatch = {
  id: string;
  repoRoot: string;
  diff: string;
  changedFiles: string[];
  createdAt: number;
};

const pendingPatches = new Map<string, SandboxPatch>();

export function saveSandboxPatch(
  repoRoot: string,
  diff: string,
  changedFiles: string[],
): SandboxPatch {
  const patch: SandboxPatch = {
    id: randomUUID().slice(0, 8),
    repoRoot,
    diff,
    changedFiles,
    createdAt: Date.now(),
  };
  pendingPatches.set(patch.id, patch);
  if (pendingPatches.size > 15) {
    const oldest = pendingPatches.keys().next().value;
    if (oldest) pendingPatches.delete(oldest);
  }
  return patch;
}

export function discardSandboxPatch(id: string): boolean {
  return pendingPatches.delete(id);
}

export async function applySandboxPatch(
  id: string,
): Promise<{ applied: boolean; files: string[]; detail: string }> {
  const patch = pendingPatches.get(id);
  if (!patch) return { applied: false, files: [], detail: "Sandbox patch not found or expired." };
  if (!patch.diff.trim()) {
    pendingPatches.delete(id);
    return { applied: false, files: [], detail: "Sandbox produced no diff to apply." };
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn("git", ["apply", "--whitespace=nowarn", "-"], {
      cwd: patch.repoRoot,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d) => {
      stderr += String(d);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `git apply exited with code ${code}`));
    });
    child.stdin.end(patch.diff.endsWith("\n") ? patch.diff : `${patch.diff}\n`);
  });
  pendingPatches.delete(id);
  return {
    applied: true,
    files: patch.changedFiles,
    detail: `Applied ${patch.changedFiles.length || 1} file(s) from sandbox.`,
  };
}
