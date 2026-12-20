import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** At most this many comments are listed; the rest are counted. */
const MAX_COMMENTS = 40;
/** A comment's text is cut at this many characters. */
const MAX_BODY = 280;

/** Runs `gh` with the given arguments in the repo and returns its stdout. Swapped out in tests. */
export type GhRunner = (args: string[]) => Promise<string>;

export type ReviewCommentsResult = { ok: boolean; text: string };

function ghRunner(root: string): GhRunner {
  return async (args) => {
    const { stdout } = await execFileAsync("gh", args, {
      cwd: root,
      windowsHide: true,
      timeout: 30_000,
    });
    return stdout;
  };
}

/** The first line of a failed command's error: gh's own stderr when it gave one. */
function firstLine(err: unknown): string {
  const stderr = (err as { stderr?: unknown } | null)?.stderr;
  const source =
    typeof stderr === "string" && stderr.trim()
      ? stderr
      : err instanceof Error
        ? err.message
        : String(err);
  return source.trim().split("\n")[0]?.slice(0, 200) ?? "";
}

/**
 * One line per inline review comment: file and line, the author, and the text with its line breaks
 * removed. The list is capped, and the rest are counted (A-052). Read only.
 */
export function formatReviewComments(items: readonly unknown[]): string {
  if (!Array.isArray(items) || items.length === 0)
    return "No review comments on this pull request.";
  const lines = items.slice(0, MAX_COMMENTS).map((raw) => {
    const c = (raw ?? {}) as {
      path?: unknown;
      line?: unknown;
      original_line?: unknown;
      body?: unknown;
      user?: { login?: unknown } | null;
    };
    const path = typeof c.path === "string" && c.path ? c.path : "";
    const lineNo = c.line ?? c.original_line;
    const where = path ? `${path}:${typeof lineNo === "number" ? lineNo : "?"}` : "(no file)";
    const login = typeof c.user?.login === "string" && c.user.login ? c.user.login : "unknown";
    const flat = typeof c.body === "string" ? c.body.replace(/\s+/g, " ").trim() : "";
    const text = flat
      ? flat.length > MAX_BODY
        ? `${flat.slice(0, MAX_BODY)}…`
        : flat
      : "(no text)";
    return `- ${where} — ${login}: ${text}`;
  });
  const more = items.length > MAX_COMMENTS ? `\n…(+${items.length - MAX_COMMENTS} more)` : "";
  return `${lines.join("\n")}${more}`;
}

/**
 * The review comments on the pull request for the repo's current branch (A-052). Read only: it never replies
 * or resolves a thread. `run` defaults to the `gh` CLI in the repo.
 */
export async function readPrReviewComments(
  root: string,
  run: GhRunner = ghRunner(root),
): Promise<ReviewCommentsResult> {
  let number: number;
  try {
    const view = JSON.parse(await run(["pr", "view", "--json", "number"])) as { number?: unknown };
    if (typeof view.number !== "number") throw new Error("no pull request number");
    number = view.number;
  } catch (err) {
    return { ok: false, text: `No pull request found for this branch: ${firstLine(err)}` };
  }
  try {
    const comments = JSON.parse(
      await run(["api", `repos/:owner/:repo/pulls/${number}/comments?per_page=100`]),
    ) as unknown;
    return {
      ok: true,
      text: `Review comments on PR #${number}:\n${formatReviewComments(Array.isArray(comments) ? comments : [])}`,
    };
  } catch (err) {
    return {
      ok: false,
      text: `Could not read the review comments on PR #${number}: ${firstLine(err)}`,
    };
  }
}
