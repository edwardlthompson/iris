import type { FamilyRules, RuleContext } from "./types.js";

export const DONE_LINE =
  "The change is in place, the checks below pass, and nothing outside the task changed.";
export const NO_DEPENDENCIES_LINE =
  "Do not add new libraries or dependencies unless the task needs one. Do not print, copy or store secrets, tokens or keys.";
const NO_CHECKS_LINE = "Run the project's own test command and make it pass.";

/** One line that names the repo's pass-or-fail commands, or a generic one when there are none. */
export function checksLine(verifyCommands: string[]): string {
  if (verifyCommands.length === 0) return NO_CHECKS_LINE;
  const list = verifyCommands.map((command) => `\`${command}\``).join(", ");
  return `Run ${list} and make each one pass.`;
}

/** The rules for any model without its own family, such as Grok (no official prompting guide found). */
export function genericRules(ctx: RuleContext): FamilyRules {
  return {
    placement: "after",
    sections: {
      done: [DONE_LINE],
      checks: [checksLine(ctx.verifyCommands)],
      evidence: ["In your final reply, list the files you changed and the result of each check."],
      constraints: [NO_DEPENDENCIES_LINE],
    },
  };
}
