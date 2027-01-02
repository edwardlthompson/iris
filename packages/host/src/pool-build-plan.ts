/**
 * Open rows of a BUILD_PLAN.md.
 *
 * A row is a list item or a table line that starts with the open glyph: "5. 🔲 [AGENT] …", "- 🔲 [HUMAN] …" or
 * "| 🔲 | … |". The legend and the rules print the same glyph inside a sentence ("state 🔲 open", "flip its 🔲 → ✅"),
 * and counting those made a finished board look open: a true "0 open" claim was rejected as a hallucination.
 */
const ROW = /^\s*(?:\d+[a-z]?[.)]|[-*+]|\|)\s*🔲(?:\s|$)/u;
const HEADING = /^(#{1,6})\s+\S/;
const FENCE = /^\s*(?:```|~~~)/;
/** The owner tag after the glyph, plain ("- 🔲 [AGENT]") or backticked ("- 🔲 `[AGENT] CRI-032`"). */
const OWNER = /^\s*(?:\d+[a-z]?[.)]|[-*+]|\|)\s*🔲\s*`?\[([A-Z]+)\]/u;
/** The heading of the quoted section. Its rows are history: the board says to prefer the lanes above. */
const QUOTED_HEADING = /^#{1,6}\s+Preserved source board\b/i;
/** The tag that closes a quoted <details> block, when the board closes it. */
const CLOSE_DETAILS = /<\/details>/i;

/**
 * The sprint a request names, like "84" in "finish the open items under Sprint 84". The last mention wins: the request
 * itself comes after any earlier chat that was quoted above it.
 */
export function sprintNamed(text: string): string | null {
  let last: string | null = null;
  for (const hit of text.matchAll(/\bsprint\s+(\d+[a-z]?)\b/gi)) last = hit[1]!.toLowerCase();
  return last;
}

/** The lines outside code fences, so an example row or an example heading in a fenced block counts for nothing. */
function proseLines(plan: string): string[] {
  const out: string[] = [];
  let fenced = false;
  for (const line of plan.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (!fenced) out.push(line);
  }
  return out;
}

/** The lines under the heading "Sprint N", up to the next heading of the same or a higher level. Null when absent. */
function sprintSection(lines: string[], sprint: string): string[] | null {
  const own = new RegExp(`^(#{1,6})\\s+sprint\\s+${sprint}\\b`, "i");
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const hit = own.exec(lines[i]!);
    if (hit) {
      start = i;
      level = hit[1]!.length;
      break;
    }
  }
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    const head = HEADING.exec(lines[i]!);
    // "### Sprint 84 Parallel" at the same level still belongs to Sprint 84.
    if (head && head[1]!.length <= level && !own.test(lines[i]!)) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end);
}

/**
 * The prose lines outside the quoted "Preserved source board" section. That section keeps the history of earlier boards,
 * and its rows are not work to do. It runs to the closing </details> tag when one follows its heading, and otherwise to
 * the end of the file. A board that never closes its details block keeps the whole of its old copy quoted.
 */
function activeLines(plan: string): string[] {
  const out: string[] = [];
  let quoted = false;
  for (const line of proseLines(plan)) {
    if (!quoted && QUOTED_HEADING.test(line)) {
      quoted = true;
      continue;
    }
    if (quoted && CLOSE_DETAILS.test(line)) {
      quoted = false;
      continue;
    }
    if (!quoted) out.push(line);
  }
  return out;
}

/**
 * How many rows are still open. When the request names a sprint that the plan has, only that sprint's rows count,
 * so an open row of another sprint does not hold a finished one open. Otherwise every active row of the plan counts.
 */
export function countOpenRows(plan: string, request = ""): number {
  const lines = activeLines(plan);
  const sprint = sprintNamed(request);
  const scoped = sprint ? sprintSection(lines, sprint) : null;
  return (scoped ?? lines).filter((line) => ROW.test(line)).length;
}

/** Owners that wait for a person, a device or an automation. The agent cannot close their rows. */
const NOT_AGENT_OWNERS = new Set(["HUMAN", "ADB", "AUTO"]);

const BUILD_PLAN_REQUEST_RE =
  /\b(build[\s._-]?plan|all\s+open\s+items?|every\s+open\s+item|sprint\s+\d+[a-z]?|do\s+not\s+(?:stop|quit)|don'?t\s+(?:stop|quit)|until\s+(?:they\s+are|all|it\s+is|everything\s+is)\s+done)\b/i;

/** True when a prompt asks to work through BUILD_PLAN.md or explicitly forbids stopping early. */
export function isBuildPlanRequest(text: string): boolean {
  return BUILD_PLAN_REQUEST_RE.test(text);
}

/**
 * The open rows the agent can close: every active row except those owned by a person, a device or an automation, so the
 * check-off nudge never asks the model to finish them. A row with no owner tag stays with the agent, as it always has.
 * When `request` names a sprint present in the plan, only that sprint's rows count.
 */
export function countOpenAgentRows(plan: string, request = ""): number {
  const lines = activeLines(plan);
  const sprint = request ? sprintNamed(request) : null;
  const scoped = sprint ? sprintSection(lines, sprint) : null;
  return (scoped ?? lines).filter((line) => {
    if (!ROW.test(line)) return false;
    const owner = OWNER.exec(line)?.[1];
    return owner === undefined || !NOT_AGENT_OWNERS.has(owner);
  }).length;
}
