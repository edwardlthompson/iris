/**
 * Brief classification and the worker's operating contract. Pure.
 * The floor keeps the local model off long or multi-step edit briefs; the runtime applies it only when the owner
 * switches it on (see route-prompt.ts).
 */

const EDIT_VERB =
  /\b(?:fix|edit|change|add|remove|delete|rename|rewrite|implement|write|create|update|refactor|patch|modify|replace|make|build|wire|move|port|convert)\b/i;
const STEP_MARKER = /\b(?:INCREMENT|STEP)\s+[A-Z0-9]\b/;
const LONG_BRIEF = 1200;

/** True when the brief asks for changes to files, not only an answer. */
export function isEditRun(brief: string, calibratedProb?: number): boolean {
  if (typeof calibratedProb === "number" && Number.isFinite(calibratedProb)) {
    if (calibratedProb >= 0.55) return true;
    if (calibratedProb < 0.35) return false;
  }
  return EDIT_VERB.test(brief);
}

/** True when an edit brief is long or has numbered steps: the local rung is kept off these runs. */
export function codingFloorApplies(brief: string, calibratedProb?: number): boolean {
  return (
    isEditRun(brief, calibratedProb) && (brief.length >= LONG_BRIEF || STEP_MARKER.test(brief))
  );
}

/**
 * The strict edit rule: an edit run never fails over to a cheaper rung. Off unless IRIS_EDIT_NO_CHEAPER_FALLBACK=1,
 * so a failed higher rung can still fall back to the free local model. The owner chose that for savings.
 */
export function strictEditRungsOn(env: Record<string, string | undefined>): boolean {
  return env.IRIS_EDIT_NO_CHEAPER_FALLBACK === "1";
}

/** With the strict rule on, failover keeps the picked rung and the richer ones above it, and drops the cheaper ones. */
export function notCheaperThan<T>(rungs: readonly T[], pickedIndex: number): T[] {
  return rungs.slice(Math.max(0, pickedIndex));
}

const LOCAL_LEG = "ollama";

/** With the floor on, a long or multi-step edit brief loses the local leg. Off by default: the owner switches it on. */
export function dropLocalForFloor<T extends { leg: string }>(
  models: T[],
  brief: string,
  floorOn: boolean,
  calibratedEditProb?: number,
): T[] {
  return floorOn && codingFloorApplies(brief, calibratedEditProb)
    ? models.filter((m) => m.leg !== LOCAL_LEG)
    : models;
}

/** An edit run keeps the start level and the richer levels; cheaper levels are dropped. Lower rank = richer. */
export function atOrRicherThan<T extends { level: string }>(
  models: T[],
  startLevel: string,
  rank: (level: string) => number,
): T[] {
  const start = rank(startLevel);
  return models.filter((m) => rank(m.level) <= start);
}

export const GUARDIAN_RULES = [
  "Guardian rules. Iris enforces these; a refused call tells you why.",
  "1. Change an existing file only with edit_file. Copy the target text exactly from read_file output, including indentation. Never use write_file to replace a file that already exists.",
  "2. Do not delete, move, rename or overwrite files with shell commands. Delete a file only if this run created it, and say so.",
  "3. Do not open or edit BUILD_PLAN.md, AGENTS.md or CLAUDE.md unless the brief names them.",
  "4. Report only what tool output in this run shows. Quote the build or test summary line exactly. Never claim success that the last run did not show.",
  "5. Do not repeat a call that just failed with the same input. After two identical failures, stop and report.",
  "6. End with a list: each file you changed, each command you ran, and the result line of each.",
].join("\n");
