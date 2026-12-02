import { checksLine, DONE_LINE, NO_DEPENDENCIES_LINE } from "./rules-generic.js";
import type { FamilyRules, RuleContext } from "./types.js";

/**
 * Claude: give it a check that comes back pass or fail, ask for the command it ran and its output,
 * and say what "fixed" looks like. Source: Anthropic's Claude Code best practices. No capital-letter
 * emphasis, because the page warns that it makes Claude over-apply a rule.
 */
export function claudeRules(ctx: RuleContext): FamilyRules {
  return {
    placement: "after",
    sections: {
      done: [DONE_LINE],
      checks: [checksLine(ctx.verifyCommands)],
      evidence: ["In your final reply, show the command you ran for each check and its output."],
      constraints: [NO_DEPENDENCIES_LINE],
    },
  };
}
