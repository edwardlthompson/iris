/**
 * Deterministic Step-1 requirements checklist splitter (`R1..Rn`).
 * Pure, zero-LLM, <1ms: extracts numbered, bulleted, and multi-clause asks
 * into structured `R1..Rn` items tracked across the turn and Adversary gate.
 */

export type RequirementStatus = "pending" | "met" | "unmet" | "deferred";

export type RequirementItem = {
  id: string;
  text: string;
  status: RequirementStatus;
  filesChanged?: string[] | undefined;
  verificationCmd?: string | undefined;
  note?: string | undefined;
};

const LIST_LINE_RE = /^\s*(?:(?:\d{1,2}[.)])|(?:[-*•])(?:\s*\[[ xX]?\])?)\s+(.+)$/;
const HEADER_SKIP_RE = /^\s*(?:#{1,6}\s|context:|background:|notes?:|constraints?:)/i;
const MULTI_CLAUSE_SPLIT_RE =
  /\s*(?:;\s+|\.\s+(?=(?:Also|Additionally|Then|Next|Finally|Make sure|Ensure|Add|Update|Fix|Wire|Write|Run)\b)|\b(?:,\s*and\s+also\s+|\s+and\s+then\s+))/;
const SHORT_ACTION_LIST_RE =
  /^(?:please\s+)?(?:commit|push|release|tag|publish|build|rebuild|test|verify|install|reinstall|uninstall|sign|deploy|launch|relaunch|restart|pair|smoke|lint|typecheck|clean|check|fix|update|open|close|merge|rebase)\b/i;
const SENTENCE_SPLIT_RE = /(?<=[.!?])\s+(?=[A-Z])/;
const ABBREV_END_RE = /\b(?:e\.g|i\.e|vs|etc|dr|mr|mrs|ms|st|jr|sr|v\d+)\.$/i;

function splitShortActionList(prose: string): string[] {
  if (!prose.includes(",") || prose.length > 120) return [];
  const parts = prose
    .replace(/,\s+and\s+/i, ", ")
    .replace(/\s+and\s+/i, ", ")
    .split(",")
    .map(cleanClause)
    .filter(Boolean);
  if (parts.length < 2 || parts.length > 6) return [];
  const valid = parts.every(
    (p) => p.split(/\s+/).length <= 4 && SHORT_ACTION_LIST_RE.test(p),
  );
  return valid ? parts : [];
}

function cleanClause(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .replace(/^[,;:\-–—\s]+|[,;\s]+$/g, "")
    .trim();
}

function splitSentences(text: string): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => cleanClause(p))
    .filter(Boolean);
  const out: string[] = [];
  for (const para of paragraphs) {
    const rough = para.split(SENTENCE_SPLIT_RE);
    let buf = "";
    for (const part of rough) {
      const candidate = buf ? `${buf} ${part}` : part;
      if (ABBREV_END_RE.test(part.trim())) {
        buf = candidate;
        continue;
      }
      const cleaned = cleanClause(candidate);
      if (cleaned.length >= 14) {
        out.push(cleaned);
      } else if (cleaned && out.length > 0) {
        out[out.length - 1] = `${out[out.length - 1]} ${cleaned}`;
      } else if (cleaned) {
        out.push(cleaned);
      }
      buf = "";
    }
    if (buf.trim()) out.push(cleanClause(buf));
  }
  return out.filter((s) => s.length >= 14);
}

/** Split a user prompt into deterministic `R1..Rn` checklist items (max 12). */
export function extractRequirementsChecklist(prompt: string): RequirementItem[] {
  const text = String(prompt || "").trim();
  if (!text) return [];

  // Strip fenced code blocks before scanning list items so code lines aren't mistaken for requirements.
  const withoutFences = text.replace(/```[\s\S]*?```/g, " [code snippet] ");
  const lines = withoutFences.split(/\r?\n/);

  const listItems: string[] = [];
  for (const line of lines) {
    if (HEADER_SKIP_RE.test(line)) continue;
    const m = LIST_LINE_RE.exec(line);
    if (m?.[1]) {
      const cleaned = cleanClause(m[1]);
      if (cleaned.length >= 6) listItems.push(cleaned);
    }
  }

  let rawItems: string[];
  if (listItems.length >= 2) {
    rawItems = listItems;
  } else {
    const prose = cleanClause(withoutFences);
    const clauses = prose
      .split(MULTI_CLAUSE_SPLIT_RE)
      .map(cleanClause)
      .filter((c) => c.length >= 10);
    if (clauses.length >= 2) {
      rawItems = clauses;
    } else {
      const actionList = splitShortActionList(prose);
      if (actionList.length >= 2) {
        rawItems = actionList;
      } else {
        const sentences = splitSentences(withoutFences);
        rawItems = sentences.length >= 2 ? sentences : [prose.slice(0, 280)];
      }
    }
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of rawItems) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item.slice(0, 260));
    if (deduped.length >= 12) break;
  }

  return deduped.map((clause, idx) => ({
    id: `R${idx + 1}`,
    text: clause,
    status: "pending",
  }));
}

/** Build the compact Step-1 checklist contract injected when a prompt has multiple requirements. */
export function formatChecklistSystemPrompt(items: readonly RequirementItem[]): string {
  if (items.length <= 1) return "";
  const lines = items.map((r) => `- ${r.id}: ${r.text}`).join("\n");
  return (
    `\n\n<requirements_checklist>\n` +
    `${lines}\n` +
    `</requirements_checklist>\n` +
    `Complete EVERY requirement (${items.map((r) => r.id).join(", ")}) before stopping. ` +
    `When finished with code changes and verification, call \`finish_turn\` listing each R# with real modified file paths and the verification command you ran.`
  );
}
