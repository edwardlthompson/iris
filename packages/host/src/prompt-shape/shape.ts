import { coveredSections } from "./coverage.js";
import { rulesFor } from "./rules.js";
import { isTaskPrompt } from "./task.js";
import type { PromptFamily, SectionKey } from "./types.js";

export type ShapeRecord = { family: PromptFamily; changed: boolean; added: SectionKey[] };
export type ShapeOutput = { text: string; record: ShapeRecord };

/** The heading each shaped section carries, and the label the live feed shows for it. */
export const SECTION_HEADINGS: Record<SectionKey, string> = {
  done: "Done when",
  checks: "Checks",
  evidence: "Evidence",
  constraints: "Constraints",
};
const AFTER_ORDER: SectionKey[] = ["done", "checks", "evidence", "constraints"];
const BEFORE_ORDER: SectionKey[] = ["constraints", "done", "checks", "evidence"];

/**
 * Adds to a task only the sections the family's rules have and the user's text lacks. The user's
 * words are kept as typed; shaping never edits them, never changes the model, and running it twice
 * gives the same text.
 */
export function shapePrompt(
  text: string,
  family: PromptFamily,
  verifyCommands: string[],
): ShapeOutput {
  const unchanged: ShapeOutput = { text, record: { family, changed: false, added: [] } };
  if (!isTaskPrompt(text)) return unchanged;

  const rules = rulesFor(family, { text, verifyCommands });
  const covered = coveredSections(text, verifyCommands);
  const order = rules.placement === "before" ? BEFORE_ORDER : AFTER_ORDER;
  const added = order.filter((key) => !covered.has(key) && (rules.sections[key]?.length ?? 0) > 0);
  if (added.length === 0) return unchanged;

  const block = added
    .map((key) =>
      [
        `## ${SECTION_HEADINGS[key]}`,
        ...(rules.sections[key] ?? []).map((line) => `- ${line}`),
      ].join("\n"),
    )
    .join("\n\n");
  const body = text.trim();
  const shaped = rules.placement === "before" ? `${block}\n\n${body}` : `${body}\n\n${block}`;
  return { text: shaped, record: { family, changed: true, added } };
}
