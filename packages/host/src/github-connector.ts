/**
 * The GitHub connector for bots (Phase 3a). Reads PRs, issues, review requests, CI checks and
 * mentions through the `gh` CLI. Reads follow the approval level, as a read does for a bot tool.
 * Comments and new PRs always wait for the owner's approval, whatever the level. No path here
 * merges, and every command passes through assertNotMerge. The polling loop that calls pollOnce
 * on a schedule belongs to Phase 1 (routines).
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  type ApprovalLevel,
  DEFAULT_APPROVAL_LEVEL,
  needsPhoneApproval,
} from "./approval-ladder.js";

/** Runs one gh command and returns its stdout. Tests inject a fake; the default is runGhCli. */
export type GithubRunner = (args: readonly string[]) => Promise<string>;

export type GithubItem = {
  kind: "pr" | "issue" | "mention";
  repo: string;
  number: number;
  title: string;
  url: string;
  updatedAt: string;
};

export type GithubCheck = {
  repo: string;
  number: number;
  name: string;
  state: string;
  link: string;
};

export type GithubItemKind = "prs" | "review_requests" | "issues" | "mentions";

export type GithubOutcome<T> =
  | { status: "done"; value: T }
  | { status: "held"; id: string; summary: string }
  | { status: "error"; message: string };

export type PollResult = {
  /** Items that are new, or whose updatedAt moved, since the last poll. */
  items: GithubItem[];
  /** CI checks on the PRs the user authored, as of this poll. */
  checks: GithubCheck[];
};

export type CommentInput = {
  kind: "pr" | "issue";
  repo: string;
  number: number;
  body: string;
};

export type OpenPrInput = {
  repo: string;
  base: string;
  head: string;
  title: string;
  body: string;
};

type Held = { summary: string; run: () => Promise<GithubOutcome<unknown>> };

const SEARCH_LIMIT = 30;
const CHECKS_PER_POLL = 10;
const MAX_BODY_CHARS = 65_536;
const MAX_TITLE_CHARS = 256;
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH_NAME = /^[A-Za-z0-9._/-]+$/;
const execFileAsync = promisify(execFile);

/**
 * The real runner. gh exits non-zero when a check is failing but still prints the list, so that
 * output is kept. Arguments go straight to execFile, with no shell.
 */
export async function runGhCli(args: readonly string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", [...args], {
      timeout: 20_000,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
    });
    return stdout;
  } catch (err) {
    const stdout = isRecord(err) ? err.stdout : undefined;
    if (typeof stdout === "string" && stdout.trim()) return stdout;
    throw err;
  }
}

/** Refuses a gh command that merges. The connector never builds one; this guards every call. */
export function assertNotMerge(args: readonly string[]): void {
  if (args.slice(0, 2).includes("merge")) {
    throw new Error("gh merge is not allowed: a bot never merges");
  }
}

export class GithubConnector {
  private readonly level: ApprovalLevel;
  private readonly runner: GithubRunner;
  private readonly held = new Map<string, Held>();
  private seen = new Map<string, string>();
  private nextId = 1;

  constructor(opts: { level?: ApprovalLevel; runner?: GithubRunner } = {}) {
    this.level = opts.level ?? DEFAULT_APPROVAL_LEVEL;
    this.runner = opts.runner ?? runGhCli;
  }

  /** Items of one kind. Runs at Ask; at Ultra safe the owner is asked first. */
  read(kind: GithubItemKind): Promise<GithubOutcome<GithubItem[]>> {
    return this.gated(`read ${kind} on GitHub`, () => this.listItems(kind));
  }

  /** CI checks on the PRs the user authored (the first few). */
  checks(): Promise<GithubOutcome<GithubCheck[]>> {
    return this.gated("read CI checks on GitHub", async () =>
      this.prChecks(await this.searchItems("pr", "--author=@me")),
    );
  }

  /** One poll: what changed since the last one, and the current checks. */
  pollOnce(): Promise<GithubOutcome<PollResult>> {
    return this.gated("poll GitHub", () => this.collect());
  }

  /** Holds a comment on a PR or an issue. It is posted only after approve(id). */
  async comment(input: CommentInput): Promise<GithubOutcome<string>> {
    const repo = checkRepo(input.repo);
    const number = checkNumber(input.number);
    const body = checkText(input.body, "body", MAX_BODY_CHARS);
    const summary = `comment on ${repo}#${number}: ${preview(body)}`;
    return this.hold(summary, () =>
      this.settle(() =>
        this.runGh([input.kind, "comment", String(number), "--repo", repo, "--body", body]),
      ),
    );
  }

  /** Holds a new PR. It is opened only after approve(id). */
  async openPr(input: OpenPrInput): Promise<GithubOutcome<string>> {
    const repo = checkRepo(input.repo);
    const base = checkBranch(input.base, "base");
    const head = checkBranch(input.head, "head");
    const title = checkText(input.title, "title", MAX_TITLE_CHARS);
    const body = checkText(input.body, "body", MAX_BODY_CHARS);
    const summary = `open PR "${title}" in ${repo} from ${head} into ${base}`;
    return this.hold(summary, () =>
      this.settle(() =>
        this.runGh([
          "pr",
          "create",
          "--repo",
          repo,
          "--base",
          base,
          "--head",
          head,
          "--title",
          title,
          "--body",
          body,
        ]),
      ),
    );
  }

  /** Runs a held action now that the owner has approved it. */
  async approve(id: string): Promise<GithubOutcome<unknown>> {
    const item = this.held.get(id);
    if (!item) return { status: "error", message: `no held action ${id}` };
    this.held.delete(id);
    return item.run();
  }

  /** Drops a held action without running it. */
  reject(id: string): boolean {
    return this.held.delete(id);
  }

  listHeld(): { id: string; summary: string }[] {
    return [...this.held].map(([id, item]) => ({ id, summary: item.summary }));
  }

  private listItems(kind: GithubItemKind): Promise<GithubItem[]> {
    switch (kind) {
      case "prs":
        return this.searchItems("pr", "--author=@me");
      case "review_requests":
        return this.searchItems("pr", "--review-requested=@me");
      case "issues":
        return this.searchItems("issue", "--involves=@me");
      case "mentions":
        return this.listMentions();
    }
  }

  private async collect(): Promise<PollResult> {
    const prs = await this.searchItems("pr", "--author=@me");
    const reviews = await this.searchItems("pr", "--review-requested=@me");
    const issues = await this.searchItems("issue", "--involves=@me");
    const mentions = await this.listMentions();
    const all = dedupeByUrl([...prs, ...reviews, ...issues, ...mentions]);
    const items = all.filter((item) => this.seen.get(item.url) !== item.updatedAt);
    this.seen = new Map(all.map((item): [string, string] => [item.url, item.updatedAt]));
    return { items, checks: await this.prChecks(prs) };
  }

  private async searchItems(kind: "pr" | "issue", qualifier: string): Promise<GithubItem[]> {
    const sub = kind === "pr" ? "prs" : "issues";
    const out = await this.runGh([
      "search",
      sub,
      qualifier,
      "--state=open",
      `--limit=${SEARCH_LIMIT}`,
      "--json",
      "number,title,url,repository,updatedAt",
    ]);
    return parseList(out).flatMap((row) => {
      const item = searchRow(row, kind);
      return item ? [item] : [];
    });
  }

  private async listMentions(): Promise<GithubItem[]> {
    const out = await this.runGh(["api", "notifications?participating=true&per_page=50"]);
    return parseList(out).flatMap((row) => {
      const item = mentionRow(row);
      return item ? [item] : [];
    });
  }

  private async prChecks(prs: GithubItem[]): Promise<GithubCheck[]> {
    const checks: GithubCheck[] = [];
    for (const pr of prs.slice(0, CHECKS_PER_POLL)) {
      try {
        const out = await this.runGh([
          "pr",
          "checks",
          String(pr.number),
          "--repo",
          pr.repo,
          "--json",
          "name,state,link",
        ]);
        for (const row of parseList(out)) {
          const check = checkRow(row, pr);
          if (check) checks.push(check);
        }
      } catch {
        // A PR with no checks makes gh exit non-zero with no output. Skip that PR.
      }
    }
    return checks;
  }

  private async runGh(args: readonly string[]): Promise<string> {
    assertNotMerge(args);
    return (await this.runner(args)).trim();
  }

  /** Runs now, or holds the work for the owner when the approval level asks before a read. */
  private gated<T>(summary: string, work: () => Promise<T>): Promise<GithubOutcome<T>> {
    if (needsPhoneApproval(this.level, "read")) {
      return Promise.resolve(this.hold(summary, () => this.settle(work)));
    }
    return this.settle(work);
  }

  private hold(
    summary: string,
    run: () => Promise<GithubOutcome<unknown>>,
  ): { status: "held"; id: string; summary: string } {
    const id = `gh-${this.nextId}`;
    this.nextId += 1;
    this.held.set(id, { summary, run });
    return { status: "held", id, summary };
  }

  private async settle<T>(work: () => Promise<T>): Promise<GithubOutcome<T>> {
    try {
      return { status: "done", value: await work() };
    } catch (err) {
      return { status: "error", message: errorText(err) };
    }
  }
}

function checkRepo(repo: string): string {
  if (!REPO_NAME.test(repo)) throw new Error(`invalid repo name: ${JSON.stringify(repo)}`);
  return repo;
}

function checkNumber(value: number): number {
  if (!Number.isInteger(value) || value < 1) throw new Error(`invalid number: ${value}`);
  return value;
}

function checkBranch(name: string, field: string): string {
  if (!BRANCH_NAME.test(name) || name.startsWith("-") || name.includes("..")) {
    throw new Error(`invalid ${field} branch: ${JSON.stringify(name)}`);
  }
  return name;
}

function checkText(value: string, field: string, max: number): string {
  const text = value.trim();
  if (!text) throw new Error(`${field} is empty`);
  if (text.length > max) throw new Error(`${field} is longer than ${max} characters`);
  return text;
}

function preview(text: string): string {
  const one = text.replace(/\s+/g, " ");
  return one.length > 80 ? `${one.slice(0, 77)}...` : one;
}

function parseList(text: string): unknown[] {
  const value: unknown = JSON.parse(text);
  if (!Array.isArray(value)) throw new Error("gh printed something other than a list");
  return value;
}

function searchRow(row: unknown, kind: "pr" | "issue"): GithubItem | null {
  if (!isRecord(row)) return null;
  const repo = isRecord(row.repository) ? str(row.repository.nameWithOwner) : null;
  const number = int(row.number);
  const title = str(row.title);
  const url = str(row.url);
  const updatedAt = str(row.updatedAt);
  if (!repo || number === null || !title || !url || !updatedAt) return null;
  return { kind, repo, number, title: clip(title), url, updatedAt };
}

/** A mention on a PR or an issue, from the notifications API. Other reasons and subjects are skipped. */
function mentionRow(row: unknown): GithubItem | null {
  if (!isRecord(row) || row.reason !== "mention" || !isRecord(row.subject)) return null;
  const repo = isRecord(row.repository) ? str(row.repository.full_name) : null;
  const subjectType = str(row.subject.type);
  const title = str(row.subject.title);
  const updatedAt = str(row.updated_at);
  const apiUrl = str(row.subject.url);
  const number = apiUrl ? int(Number(apiUrl.split("/").pop())) : null;
  if (!repo || number === null || !title || !updatedAt) return null;
  if (subjectType !== "PullRequest" && subjectType !== "Issue") return null;
  const path = subjectType === "PullRequest" ? "pull" : "issues";
  const url = `https://github.com/${repo}/${path}/${number}`;
  return { kind: "mention", repo, number, title: clip(title), url, updatedAt };
}

function checkRow(row: unknown, pr: GithubItem): GithubCheck | null {
  if (!isRecord(row)) return null;
  const name = str(row.name);
  const state = str(row.state);
  if (!name || !state) return null;
  return {
    repo: pr.repo,
    number: pr.number,
    name: clip(name),
    state,
    link: str(row.link) ?? "",
  };
}

/** Keeps the first copy of each item, so a PR you authored stays a PR when you were also mentioned on it. */
function dedupeByUrl(items: GithubItem[]): GithubItem[] {
  const byUrl = new Map<string, GithubItem>();
  for (const item of items) {
    if (!byUrl.has(item.url)) byUrl.set(item.url, item);
  }
  return [...byUrl.values()];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function int(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

function clip(text: string): string {
  return text.slice(0, 300);
}

function errorText(err: unknown): string {
  return clip(err instanceof Error ? err.message : String(err));
}
