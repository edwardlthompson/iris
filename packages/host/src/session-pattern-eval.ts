import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Clean-room continuous-learning session evaluator (inspired by affaan-m/ECC continuous-learning). */

export type SessionPatternCategory = "error-resolution" | "debugging" | "workflow";
export type SessionEvent = {
  role: "user" | "assistant" | "tool";
  toolName?: string | undefined;
  command?: string | undefined;
  filePath?: string | undefined;
  failed?: boolean | undefined;
  text?: string | undefined;
};
export type LearnedSkillCandidate = {
  slug: string;
  category: SessionPatternCategory;
  summary: string;
  evidenceCount: number;
  draftMarkdown: string;
};
export type EvaluateSessionOptions = {
  minUserMessages?: number | undefined;
  minRepeats?: number | undefined;
  sessionId?: string | undefined;
};

const sanitizeSlug = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "learned-pattern";

function draftSkill(
  slug: string,
  category: SessionPatternCategory,
  summary: string,
  evidenceCount: number,
  details: string[],
): LearnedSkillCandidate {
  const draftMarkdown = [
    "---",
    `name: ${slug}`,
    `description: "${summary.replace(/"/g, "'")}"`,
    "status: draft",
    `category: ${category}`,
    "---",
    "",
    `# ${slug}`,
    "",
    summary,
    "",
    `Observed ${evidenceCount} time(s) during session evaluation (review before activating):`,
    ...details.map((d) => `- ${d}`),
    "",
  ].join("\n");
  return { slug, category, summary, evidenceCount, draftMarkdown };
}

/** Evaluates finished session events locally and returns draft skill candidates (no LLM spend). */
export function evaluateSessionPatterns(
  events: readonly SessionEvent[],
  opts?: EvaluateSessionOptions,
): LearnedSkillCandidate[] {
  const minUser = opts?.minUserMessages ?? 10;
  const minRepeats = opts?.minRepeats ?? 2;
  if (events.filter((e) => e.role === "user").length < minUser) return [];

  const candidates: LearnedSkillCandidate[] = [];
  let errorRecoveries = 0;
  const recoveryTools = new Set<string>();
  const touchedFiles = new Map<string, number>();
  const commandCounts = new Map<string, number>();

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i]!;
    if (ev.role === "tool" && ev.failed) {
      const next = events[i + 1];
      if (next?.role === "tool" && !next.failed) {
        errorRecoveries += 1;
        if (next.toolName) recoveryTools.add(next.toolName);
      }
    }
    if (ev.filePath) touchedFiles.set(ev.filePath, (touchedFiles.get(ev.filePath) ?? 0) + 1);
    if (ev.command) {
      const norm = ev.command.trim().replace(/\s+/g, " ").slice(0, 80);
      commandCounts.set(norm, (commandCounts.get(norm) ?? 0) + 1);
    }
  }

  const tag = opts?.sessionId ? `-${sanitizeSlug(opts.sessionId).slice(0, 12)}` : "";
  if (errorRecoveries >= minRepeats) {
    candidates.push(
      draftSkill(
        sanitizeSlug(`error-recovery${tag}`),
        "error-resolution",
        "Repeated error-to-fix recovery sequence detected; review and codify the diagnostic checklist.",
        errorRecoveries,
        [`Recovery tools used: ${[...recoveryTools].join(", ") || "tool sequence"}`],
      ),
    );
  }
  const hotspots = [...touchedFiles.entries()]
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  if (hotspots.length >= 2) {
    candidates.push(
      draftSkill(
        sanitizeSlug(`debug-hotspot${tag}`),
        "debugging",
        "Multi-file debugging cluster detected across repeated edits/reads.",
        hotspots.reduce((sum, [, c]) => sum + c, 0),
        hotspots.map(([path, c]) => `\`${path}\` (${c} touches)`),
      ),
    );
  }
  const repeatedCmds = [...commandCounts.entries()]
    .filter(([, count]) => count >= minRepeats + 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  if (repeatedCmds.length > 0) {
    candidates.push(
      draftSkill(
        sanitizeSlug(`recurring-workflow${tag}`),
        "workflow",
        "Repeated verification/workflow command sequence worth saving as a skill.",
        repeatedCmds[0]![1],
        repeatedCmds.map(([cmd, c]) => `\`${cmd}\` (${c}x)`),
      ),
    );
  }
  return candidates;
}

/** Writes candidate drafts under `~/.iris/learned-skills/` (never auto-activates them). */
export function writeLearnedSkillDrafts(
  candidates: readonly LearnedSkillCandidate[],
  baseDir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "learned-skills"),
): string[] {
  if (!candidates.length) return [];
  mkdirSync(baseDir, { recursive: true });
  return candidates.map((c) => {
    const file = join(baseDir, `${sanitizeSlug(c.slug)}.md`);
    writeFileSync(file, c.draftMarkdown, "utf8");
    return file;
  });
}
