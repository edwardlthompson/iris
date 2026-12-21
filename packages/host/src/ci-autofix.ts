import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type PrSummary = {
  number: number;
  title: string;
  state: string;
  headRefName: string;
  isDraft: boolean;
  url: string;
  statusCheckRollup?: unknown[];
};

export type FailedCiLog = {
  ok: boolean;
  runId?: string;
  workflowName?: string;
  branch?: string;
  log?: string;
  error?: string;
};

async function runGh(root: string, args: string[], timeoutMs = 20_000): Promise<string> {
  const { stdout } = await execFileAsync("gh", args, {
    cwd: resolve(root),
    windowsHide: true,
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
  });
  return stdout;
}

/** List pull requests with checks & draft status (A-026). */
export async function listRepoPrs(root: string, limit = 30): Promise<PrSummary[]> {
  try {
    const raw = await runGh(root, [
      "pr",
      "list",
      "--limit",
      String(Math.max(1, Math.min(100, limit))),
      "--json",
      "number,title,state,headRefName,isDraft,url,statusCheckRollup",
    ]);
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PrSummary[]) : [];
  } catch {
    return [];
  }
}

/** Fetch failed GitHub Actions CI run logs for automatic diagnosis/fix loops (A-030). */
export async function fetchFailedCiLogs(root: string, runId?: string): Promise<FailedCiLog> {
  try {
    let targetId = runId?.trim() || "";
    let workflowName = "";
    let branch = "";
    if (!targetId) {
      const listRaw = await runGh(root, [
        "run",
        "list",
        "--status",
        "failure",
        "--limit",
        "1",
        "--json",
        "databaseId,workflowName,headBranch",
      ]);
      const runs = JSON.parse(listRaw) as Array<{
        databaseId?: number;
        workflowName?: string;
        headBranch?: string;
      }>;
      const first = runs[0];
      if (!first?.databaseId) {
        return { ok: false, error: "No failing CI runs found." };
      }
      targetId = String(first.databaseId);
      workflowName = first.workflowName || "";
      branch = first.headBranch || "";
    }
    const log = await runGh(root, ["run", "view", targetId, "--log-failed"], 30_000);
    return {
      ok: true,
      runId: targetId,
      ...(workflowName ? { workflowName } : {}),
      ...(branch ? { branch } : {}),
      log: log.slice(-12_000),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Submit a structured PR review (COMMENT / APPROVE / REQUEST_CHANGES). Caller must enforce approval gate (A-029). */
export async function submitPrReview(
  root: string,
  prNumber: number,
  event: "comment" | "approve" | "request-changes",
  body: string,
): Promise<{ ok: boolean; message: string }> {
  const num = Math.round(Number(prNumber));
  if (!Number.isFinite(num) || num <= 0) return { ok: false, message: "Invalid PR number." };
  const flag =
    event === "approve"
      ? "--approve"
      : event === "request-changes"
        ? "--request-changes"
        : "--comment";
  try {
    const out = await runGh(root, [
      "pr",
      "review",
      String(num),
      flag,
      "--body",
      String(body || ""),
    ]);
    return { ok: true, message: out.trim() || `Submitted ${event} review on PR #${num}.` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Open a draft PR with optional base branch (A-026). */
export async function createDraftPr(
  root: string,
  title: string,
  body: string,
  base?: string,
): Promise<{ ok: boolean; url?: string; error?: string }> {
  const args = ["pr", "create", "--draft", "--title", title.trim(), "--body", body.trim()];
  if (base?.trim()) args.push("--base", base.trim());
  try {
    const out = await runGh(root, args);
    return { ok: true, url: out.trim() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Read a GitHub issue for ticket-to-PR flows (A-032). */
export async function fetchGithubIssue(
  root: string,
  issueNumber: number,
): Promise<{
  ok: boolean;
  number?: number;
  title?: string;
  body?: string;
  url?: string;
  error?: string;
}> {
  const num = Math.round(Number(issueNumber));
  if (!Number.isFinite(num) || num <= 0) return { ok: false, error: "Invalid issue number." };
  try {
    const raw = await runGh(root, [
      "issue",
      "view",
      String(num),
      "--json",
      "number,title,body,url",
    ]);
    const parsed = JSON.parse(raw) as {
      number?: number;
      title?: string;
      body?: string;
      url?: string;
    };
    return {
      ok: true,
      number: parsed.number ?? num,
      title: parsed.title || "",
      body: (parsed.body || "").slice(0, 8000),
      url: parsed.url || "",
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Post a status comment on a GitHub issue. Caller must enforce approval gate (A-032). */
export async function commentOnGithubIssue(
  root: string,
  issueNumber: number,
  body: string,
): Promise<{ ok: boolean; message: string }> {
  const num = Math.round(Number(issueNumber));
  if (!Number.isFinite(num) || num <= 0) return { ok: false, message: "Invalid issue number." };
  try {
    const out = await runGh(root, ["issue", "comment", String(num), "--body", String(body || "")]);
    return { ok: true, message: out.trim() || `Commented on issue #${num}.` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
