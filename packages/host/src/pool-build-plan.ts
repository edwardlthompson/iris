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
 * How many rows are still open. When the request names a sprint that the plan has, only that sprint's rows count,
 * so an open row of another sprint does not hold a finished one open. Otherwise every row of the plan counts.
 */
export function countOpenRows(plan: string, request = ""): number {
  const lines = proseLines(plan);
  const sprint = sprintNamed(request);
  const scoped = sprint ? sprintSection(lines, sprint) : null;
  return (scoped ?? lines).filter((line) => ROW.test(line)).length;
}
