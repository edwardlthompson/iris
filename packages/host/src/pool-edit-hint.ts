/**
 * The hint an edit miss shows: the region of the file that best matches the target the model sent, numbered, with the
 * lines that differ marked ">". A model that sees exactly where its text diverged fixes the target in one step. Pure:
 * no file access, so the same rule serves every edit path.
 */

const MAX_TARGET_LINES = 200;
const MAX_HINT_LINES = 48;
const WORD = /[a-z0-9_$]{3,}/g;

function norm(line: string): string {
  return line.trim().replace(/\s+/g, " ").toLowerCase();
}

function wordsOf(normLine: string): Set<string> {
  return new Set(normLine.match(WORD) ?? []);
}

/** A file line matches a target line when it is equal, or when it contains the target line (a dropped `;`, say). */
function lineMatches(have: string, want: string): boolean {
  if (want === "") return false;
  return have === want || (want.length >= 4 && have.includes(want));
}

/** 3 for a matching line, up to 2 for lines that share words with the target line, else 0. */
function lineScore(
  have: string,
  want: string,
  haveWords: Set<string>,
  wantWords: Set<string>,
): number {
  if (lineMatches(have, want)) return 3;
  let shared = 0;
  for (const word of haveWords) if (wantWords.has(word)) shared += 1;
  return Math.min(shared, 2);
}

export function closestWindowHint(src: string, target: string): string {
  const want = target
    .replace(/\r\n/g, "\n")
    .replace(/\n+$/, "")
    .split("\n")
    .slice(0, MAX_TARGET_LINES)
    .map(norm);
  if (want.every((l) => l === "")) return "";

  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const size = Math.min(want.length, lines.length);
  if (size === 0) return "";
  const have = lines.map(norm);
  const haveWords = have.map(wordsOf);
  const wantWords = want.map(wordsOf);

  // The window with the best total score. The first best one wins, and a window scoring nothing is no hint at all.
  let bestAt = -1;
  let bestScore = 0;
  for (let at = 0; at + size <= lines.length; at += 1) {
    let score = 0;
    for (let j = 0; j < size; j += 1) {
      score += lineScore(have[at + j]!, want[j]!, haveWords[at + j]!, wantWords[j]!);
    }
    if (score > bestScore) {
      bestScore = score;
      bestAt = at;
    }
  }
  if (bestAt < 0) return "";

  const from = Math.max(0, bestAt - 2);
  const to = Math.min(lines.length, bestAt + size + 2, from + MAX_HINT_LINES);
  const out: string[] = [];
  for (let k = from; k < to; k += 1) {
    const inBlock = k >= bestAt && k < bestAt + size;
    const j = k - bestAt;
    const differs = inBlock && lineScore(have[k]!, want[j]!, haveWords[k]!, wantWords[j]!) < 3;
    out.push(`${differs ? ">" : " "}${k + 1}|${lines[k]}`);
  }
  return out.join("\n");
}
