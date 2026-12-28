/**
 * Clean-room diff hygiene auditor (inspired by affaan-m/ECC PostToolUse/Stop console & doc checks).
 * Audits added lines in unified diffs for stray debug statements and flags unsolicited doc sprawl.
 */

export type DebugFinding = {
  file: string;
  line: string;
  kind: string;
};

const CODE_FILE_RE = /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx|py|rb|go)$/i;
const TEST_OR_FIXTURE_RE = /(?:^|\/)(?:tests?|__tests__|fixtures?|scripts)\/|\.test\.|\.spec\./i;

const DEBUG_PATTERNS: ReadonlyArray<{ kind: string; re: RegExp }> = [
  { kind: "console.log", re: /\bconsole\.log\s*\(/ },
  { kind: "debugger", re: /^\s*debugger\s*;?\s*$/ },
  { kind: "binding.pry", re: /\bbinding\.pry\b/ },
  { kind: "pdb.set_trace", re: /\bpdb\.set_trace\s*\(/ },
];

const ALLOWED_DOC_BASENAMES = new Set([
  "README.md",
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "CONVENTIONS.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "CHANGELOG.md",
  "BUILD_PLAN.md",
  "COMPLETED_TASKS.md",
  "GAP_LIST.md",
  "PROJECT_CHECKLIST.md",
  "LICENSE",
  "LICENSE.md",
  "NOTICE",
]);

const ALLOWED_DOC_PREFIXES = ["docs/", ".agent/", ".cursor/", ".github/", ".clinerules/"];

/** Scans added (`+`) lines of a unified git diff for leftover debug statements in non-test code. */
export function auditDiffForDebugStatements(diffText: string): DebugFinding[] {
  const findings: DebugFinding[] = [];
  let currentFile = "";
  for (const rawLine of diffText.split(/\r?\n/)) {
    if (rawLine.startsWith("+++ b/")) {
      currentFile = rawLine.slice(6).replace(/\\/g, "/");
      continue;
    }
    if (!currentFile || !CODE_FILE_RE.test(currentFile) || TEST_OR_FIXTURE_RE.test(currentFile)) {
      continue;
    }
    if (!rawLine.startsWith("+") || rawLine.startsWith("+++")) continue;
    const content = rawLine.slice(1);
    const trimmed = content.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("#") || trimmed.startsWith("*")) continue;
    for (const pat of DEBUG_PATTERNS) {
      if (pat.re.test(content)) {
        findings.push({ file: currentFile, line: trimmed.slice(0, 120), kind: pat.kind });
      }
    }
  }
  return findings;
}

/** Returns newly added `.md`/`.txt` paths outside standard repo doc locations. */
export function detectDocSprawl(addedPaths: readonly string[]): string[] {
  const flagged: string[] = [];
  for (const rawPath of addedPaths) {
    const norm = rawPath.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!/\.(md|txt)$/i.test(norm)) continue;
    const base = norm.split("/").pop() ?? norm;
    if (ALLOWED_DOC_BASENAMES.has(base)) continue;
    if (ALLOWED_DOC_PREFIXES.some((p) => norm.startsWith(p))) continue;
    flagged.push(norm);
  }
  return flagged;
}
