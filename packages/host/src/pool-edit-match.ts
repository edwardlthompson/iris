/**
 * Pure edit matcher for edit_file. A target must match exactly one place in the file: first as written, then as a
 * block of lines with surrounding whitespace ignored. Line endings are normalised for matching and the file's own
 * style is restored on the way out. Several matches are refused, never replaced all at once.
 */

export type EditPair = { target: string; replacement: string };
export type EditOutcome =
  { ok: true; text: string; replacements: number } | { ok: false; message: string; index?: number };
type Step = { ok: true; text: string } | { ok: false; message: string };

const toLf = (s: string): string => s.replace(/\r\n/g, "\n");

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    count += 1;
    at = haystack.indexOf(needle, at + needle.length);
  }
  return count;
}

const leadingWhitespace = (line: string): string => /^[ \t]*/.exec(line)?.[0] ?? "";

function trimBlankEdges(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && (lines[start] ?? "").trim() === "") start += 1;
  while (end > start && (lines[end - 1] ?? "").trim() === "") end -= 1;
  return lines.slice(start, end);
}

function lineHits(fileLines: string[], block: string[]): number[] {
  const want = block.map((line) => line.trim());
  const hits: number[] = [];
  for (let at = 0; at + want.length <= fileLines.length; at += 1) {
    if (want.every((w, k) => (fileLines[at + k] ?? "").trim() === w)) hits.push(at);
  }
  return hits;
}

/** Re-indent replacement lines written against the target's indentation so they sit at the file's indentation. */
function reindent(lines: string[], fromIndent: string, toIndent: string): string[] {
  return lines.map((line) => {
    if (line.trim() === "") return "";
    return line.startsWith(fromIndent) ? toIndent + line.slice(fromIndent.length) : line;
  });
}

const NOT_FOUND =
  "Edit failed: the target text was not found in the file. Copy the exact lines from read_file, including indentation.";
const manyPlaces = (n: number): string =>
  `Edit failed: the target text matches ${n} places in the file, so nothing was changed. Include more surrounding lines so the target matches exactly once.`;

function applyStep(text: string, pair: EditPair): Step {
  const target = toLf(pair.target);
  const replacement = toLf(pair.replacement);
  if (target.trim() === "") return { ok: false, message: "Edit failed: the target text is empty." };
  const exact = countOccurrences(text, target);
  if (exact === 1) {
    const at = text.indexOf(target);
    return { ok: true, text: text.slice(0, at) + replacement + text.slice(at + target.length) };
  }
  if (exact > 1) return { ok: false, message: manyPlaces(exact) };
  const fileLines = text.split("\n");
  const block = trimBlankEdges(target.split("\n"));
  const hits = lineHits(fileLines, block);
  if (hits.length === 0) return { ok: false, message: NOT_FOUND };
  if (hits.length > 1) return { ok: false, message: manyPlaces(hits.length) };
  const at = hits[0] ?? 0;
  const body =
    replacement.trim() === ""
      ? []
      : reindent(
          replacement.split("\n"),
          leadingWhitespace(block[0] ?? ""),
          leadingWhitespace(fileLines[at] ?? ""),
        );
  const out = [...fileLines.slice(0, at), ...body, ...fileLines.slice(at + block.length)];
  return { ok: true, text: out.join("\n") };
}

/** Apply the pairs in order to the file text. Any pair that does not match exactly once refuses the whole edit. */
export function applyEditPairs(original: string, pairs: readonly EditPair[]): EditOutcome {
  if (pairs.length === 0) return { ok: false, message: "Edit failed: no edit was given." };
  const crlf = original.includes("\r\n");
  let text = toLf(original);
  for (let idx = 0; idx < pairs.length; idx += 1) {
    const pair = pairs[idx];
    if (!pair) continue;
    const step = applyStep(text, pair);
    if (!step.ok) return { ...step, index: idx + 1 };
    text = step.text;
  }
  return { ok: true, text: crlf ? text.replace(/\n/g, "\r\n") : text, replacements: pairs.length };
}

const identifiers = (s: string): string[] => s.match(/[A-Za-z_][A-Za-z0-9_]{2,}/g) ?? [];

/** Identifiers present before an edit and absent after it. A warning signal for the runtime, not a block. */
export function silentRemovals(before: string, after: string): string[] {
  const kept = new Set(identifiers(after));
  return [...new Set(identifiers(before))].filter((name) => !kept.has(name));
}
