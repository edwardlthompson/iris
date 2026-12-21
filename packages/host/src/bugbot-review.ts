export type BugbotSeverity = "critical" | "high" | "medium" | "low";

export type BugbotFinding = {
  file: string;
  line: number;
  severity: BugbotSeverity;
  category: string;
  summary: string;
  suggestedFix: string;
};

/** Build a structured Bugbot-style diff review prompt demanding JSON findings (A-028). */
export function buildBugbotPrompt(diff: string, rules = ""): string {
  return [
    "You are an automated Bugbot-style code reviewer.",
    "Inspect ONLY real logic bugs, edge cases, race conditions, type/null hazards, security flaws, and broken wiring in the diff below.",
    "Skip formatting or style nitpicks. Return STRICT JSON matching:",
    '{"findings":[{"file":"path","line":1,"severity":"critical|high|medium|low","category":"bug|security|perf|wiring","summary":"...","suggestedFix":"..."}]}',
    rules ? `\nProject rules:\n${rules.slice(0, 2000)}` : "",
    `\nDiff:\n${diff.slice(0, 24_000)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

const VALID_SEV = new Set<BugbotSeverity>(["critical", "high", "medium", "low"]);

/** Parse model output (raw JSON or fenced JSON block) into normalized structured Bugbot findings. */
export function parseBugbotFindings(raw: string): BugbotFinding[] {
  const text = String(raw || "").trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1] ?? text;
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  const slice = start >= 0 && end > start ? fenced.slice(start, end + 1) : fenced;
  try {
    const parsed = JSON.parse(slice) as { findings?: unknown[] };
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.findings)
        ? parsed.findings
        : [];
    const out: BugbotFinding[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const file = String(rec.file || "").trim();
      const summary = String(rec.summary || "").trim();
      if (!file || !summary) continue;
      const rawSev = String(rec.severity || "medium").toLowerCase() as BugbotSeverity;
      out.push({
        file,
        line: Math.max(1, Math.round(Number(rec.line) || 1)),
        severity: VALID_SEV.has(rawSev) ? rawSev : "medium",
        category: String(rec.category || "bug").slice(0, 40),
        summary: summary.slice(0, 400),
        suggestedFix: String(rec.suggestedFix || "").slice(0, 400),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function formatBugbotFindings(findings: readonly BugbotFinding[]): string {
  if (!findings.length) return "No high-confidence bugs or security issues found.";
  return findings
    .map(
      (f, i) =>
        `${i + 1}. [${f.severity.toUpperCase()}] ${f.file}:${f.line} (${f.category}) — ${f.summary}${f.suggestedFix ? `\n   Fix: ${f.suggestedFix}` : ""}`,
    )
    .join("\n");
}
