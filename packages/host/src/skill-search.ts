/**
 * Skill search for large catalogues (STR-12). A catalogue of hundreds of skills cannot all be sent to the model, so the
 * bot gets the best matches for its task instead. A word in a skill's name counts for more than a word in its description.
 * Disabled skills are never returned.
 */
import type { DiscoveredSkill } from "./skill-loader.js";

const STOP = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "to",
  "of",
  "for",
  "in",
  "on",
  "with",
  "my",
  "is",
  "it",
  "this",
  "that",
  "use",
  "when",
  "by",
]);

/** The distinct search words of a text: lowercase letters and digits, without stop words or one-letter pieces. */
export function skillTerms(text: string): string[] {
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
  return [...new Set(words)];
}

export const SKILL_SEARCH_DEFAULT_LIMIT = 8;

/** The best matches for a task, best first, at most `limit`. A query with no search words returns nothing. */
export function rankSkills(
  skills: readonly DiscoveredSkill[],
  query: string,
  limit: number = SKILL_SEARCH_DEFAULT_LIMIT,
): DiscoveredSkill[] {
  const terms = skillTerms(query);
  if (terms.length === 0) return [];
  const scored: Array<{ skill: DiscoveredSkill; score: number }> = [];
  for (const skill of skills) {
    if (skill.disabled) continue;
    const inName = new Set(skillTerms(skill.name.replace(/[-_]/g, " ")));
    const inDescription = new Set(skillTerms(skill.description));
    let score = 0;
    for (const t of terms) {
      if (inName.has(t)) score += 3;
      else if (inDescription.has(t)) score += 1;
    }
    if (score > 0) scored.push({ skill, score });
  }
  scored.sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name));
  return scored.slice(0, Math.max(1, Math.floor(limit))).map((s) => s.skill);
}
