import { checksLine, DONE_LINE, NO_DEPENDENCIES_LINE } from "./rules-generic.js";
import type { FamilyRules, RuleContext } from "./types.js";

const KEEP_GOING =
  "Keep going until the task is done. Note any assumption in your final reply instead of stopping to ask, unless a step needs a decision only the user can make.";
const ASKS_THE_USER = /\b(ask|confirm|check with)\b/i;

/**
 * GPT-5: say to keep going and to list assumptions instead of stopping, require a test and a review
 * of its own diff, and end with a short summary. Source: OpenAI's GPT-5 prompting guide and coding
 * cheatsheet. The keep-going line is left out when the user already asks to be consulted, because
 * conflicting instructions cost GPT-5 reasoning.
 */
export function gptRules(ctx: RuleContext): FamilyRules {
  const constraints = [
    "Complete all parts of the task and fix related issues uncovered in the touched files.",
    NO_DEPENDENCIES_LINE,
  ];
  if (!ASKS_THE_USER.test(ctx.text)) constraints.unshift(KEEP_GOING);
  return {
    placement: "after",
    sections: {
      done: [DONE_LINE],
      checks: [checksLine(ctx.verifyCommands), "Test your change before you finish."],
      evidence: [
        "End with a short bulleted summary of the files you changed and the check results.",
      ],
      constraints,
    },
  };
}
