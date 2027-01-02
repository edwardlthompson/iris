/**
 * The dependency security scan (GAP-06). It reads `pnpm audit --json`, keeps the worst findings first and capped, and
 * formats one PR comment. It never changes the repo. Posting the comment is a separate call, made only on the owner's
 * explicit request. pnpm has written its audit JSON in two shapes over time, so both are read.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const AUDIT_SEVERITIES = ["critical", "high", "moderate", "low", "info"] as const;
export type AuditSeverity = (typeof AUDIT_SEVERITIES)[number];

export type AuditFinding = {
  name: string;
  severity: AuditSeverity;
  title: string;
  url: string;
  range: string;
  fixed: boolean;
};

/** The most findings one comment lists. The rest are counted, not listed. */
export const AUDIT_LIST_CAP = 25;
/** A PR comment stays well under the host's message limits. */
export const AUDIT_COMMENT_CAP = 6000;

const RANK: Record<AuditSeverity, number> = { critical: 0, high: 1, moderate: 2, low: 3, info: 4 };

function text(value: unknown, max = 160): string {
  return String(value ?? "")
    .replace(/[\r\n`|]/g, " ")
    .trim()
    .slice(0, max);
}

function severity(value: unknown): AuditSeverity {
  const v = String(value ?? "").toLowerCase();
  return (AUDIT_SEVERITIES as readonly string[]).includes(v) ? (v as AuditSeverity) : "info";
}

/**
 * Reads the findings from either audit shape: the older `advisories` list keyed by id, or the newer `vulnerabilities`
 * map keyed by package name. An unknown severity counts as info, so nothing is dropped silently.
 */
export function parsePnpmAudit(raw: unknown): AuditFinding[] {
  if (!raw || typeof raw !== "object") return [];
  const root = raw as Record<string, unknown>;
  const out: AuditFinding[] = [];
  const advisories = root.advisories;
  if (advisories && typeof advisories === "object") {
    for (const item of Object.values(advisories as Record<string, unknown>)) {
      const a = (item ?? {}) as Record<string, unknown>;
      const patched = typeof a.patched_versions === "string" ? a.patched_versions : "";
      out.push({
        name: text(a.module_name, 120),
        severity: severity(a.severity),
        title: text(a.title),
        url: text(a.url, 300),
        range: text(a.vulnerable_versions, 80),
        fixed: patched !== "" && patched !== "<0.0.0",
      });
    }
  }
  const vulnerabilities = root.vulnerabilities;
  if (vulnerabilities && typeof vulnerabilities === "object") {
    for (const [name, item] of Object.entries(vulnerabilities as Record<string, unknown>)) {
      const v = (item ?? {}) as Record<string, unknown>;
      const via = Array.isArray(v.via) ? v.via : [];
      const advisory = via.find((x) => x !== null && typeof x === "object") as
        Record<string, unknown> | undefined;
      out.push({
        name: text(name, 120),
        severity: severity(v.severity),
        title: text(advisory?.title),
        url: text(advisory?.url, 300),
        range: text(v.range, 80),
        fixed: Boolean(v.fixAvailable),
      });
    }
  }
  return out;
}

export type AuditSummary = {
  total: number;
  counts: Record<AuditSeverity, number>;
  shown: AuditFinding[];
};

/** Counts by severity, and the worst findings first, capped at AUDIT_LIST_CAP. */
export function summarizeAudit(
  findings: readonly AuditFinding[],
  cap = AUDIT_LIST_CAP,
): AuditSummary {
  const counts = { critical: 0, high: 0, moderate: 0, low: 0, info: 0 } satisfies Record<
    AuditSeverity,
    number
  >;
  for (const f of findings) counts[f.severity] += 1;
  const sorted = [...findings].sort(
    (a, b) => RANK[a.severity] - RANK[b.severity] || a.name.localeCompare(b.name),
  );
  return { total: findings.length, counts, shown: sorted.slice(0, cap) };
}

/** The PR comment. It names what it found, lists the worst items, and says nothing was changed. */
export function formatAuditComment(
  findings: readonly AuditFinding[],
  cap = AUDIT_LIST_CAP,
): string {
  if (findings.length === 0) {
    return "## Dependency audit\n\nNo known vulnerabilities in the installed dependencies.\n\nNothing was changed.";
  }
  const s = summarizeAudit(findings, cap);
  const counts = AUDIT_SEVERITIES.filter((sev) => s.counts[sev] > 0)
    .map((sev) => `${s.counts[sev]} ${sev}`)
    .join(", ");
  // The formatter cleans its own input too: a finding built by hand must not break the comment's markdown.
  const lines = s.shown.map((f) => {
    const fix = f.fixed ? "fix available" : "no fix yet";
    const link = /^https:\/\/[^\s`<>]+$/.test(f.url) ? ` ${f.url}` : "";
    const range = text(f.range, 80);
    return `- **${f.severity}** \`${text(f.name, 120)}\` ${range ? `(${range}) ` : ""}— ${text(f.title) || "advisory"}, ${fix}.${link}`;
  });
  const more = s.total > s.shown.length ? `\n\nShowing ${s.shown.length} of ${s.total}.` : "";
  const body = [
    "## Dependency audit",
    "",
    `Found ${s.total} ${s.total === 1 ? "issue" : "issues"}: ${counts}.`,
    "",
    ...lines,
    more,
    "",
    "Nothing was changed. Read each advisory before you update.",
  ].join("\n");
  return body.length <= AUDIT_COMMENT_CAP
    ? body
    : `${body.slice(0, AUDIT_COMMENT_CAP - 20).trimEnd()}\n\n…truncated`;
}

/** Runs the audit and returns its stdout. Injected in tests, so no test needs a network or pnpm. */
export type AuditRunner = (root: string) => Promise<string>;

/**
 * pnpm exits non-zero when it finds issues, so the output is read even then. On Windows pnpm is a .cmd file, which
 * needs the shell; the arguments are fixed, so nothing from the caller reaches the shell.
 */
export const defaultAuditRunner: AuditRunner = async (root) => {
  const win = process.platform === "win32";
  try {
    const { stdout } = await execFileAsync(win ? "pnpm.cmd" : "pnpm", ["audit", "--json"], {
      cwd: root,
      timeout: 120_000,
      maxBuffer: 20 * 1024 * 1024,
      windowsHide: true,
      shell: win,
    });
    return stdout;
  } catch (err) {
    const stdout = (err as { stdout?: unknown }).stdout;
    if (typeof stdout === "string" && stdout.trim().startsWith("{")) return stdout;
    throw err;
  }
};

export async function runPnpmAudit(
  root: string,
  run: AuditRunner = defaultAuditRunner,
): Promise<{ ok: true; findings: AuditFinding[] } | { ok: false; error: string }> {
  try {
    const raw = await run(root);
    return { ok: true, findings: parsePnpmAudit(JSON.parse(raw)) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export type GhRunner = (args: string[]) => Promise<string>;

/** Posts the comment to one PR with gh. The body is one argument, so nothing is parsed by a shell. */
export async function postAuditComment(
  pr: number,
  body: string,
  gh: GhRunner = defaultGhRunner,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!Number.isInteger(pr) || pr < 1 || pr > 10_000_000)
    return { ok: false, error: "A PR number is needed." };
  if (body.length === 0 || body.length > AUDIT_COMMENT_CAP)
    return { ok: false, error: "The comment is empty or too long." };
  try {
    const out = await gh(["pr", "comment", String(pr), "--body", body]);
    return { ok: true, url: out.trim() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const defaultGhRunner: GhRunner = async (args) => {
  const { stdout } = await execFileAsync("gh", args, {
    timeout: 60_000,
    windowsHide: true,
    maxBuffer: 2 * 1024 * 1024,
  });
  return stdout;
};
