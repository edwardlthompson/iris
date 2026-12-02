import { checksLine, DONE_LINE } from "./rules-generic.js";
import type { FamilyRules, RuleContext } from "./types.js";

/**
 * Gemini: state the rules and the output format first, then the task. Request a unit test for new
 * code. Name the libraries it may use. Source: Google's prompt-design strategies and the Android Studio
 * agent best practices, which say to name the libraries and to ask for tests with new code.
 */
export function geminiRules(ctx: RuleContext): FamilyRules {
  return {
    placement: "before",
    sections: {
      done: [DONE_LINE],
      checks: [checksLine(ctx.verifyCommands), "Add a unit test for any new code, and run it."],
      evidence: [
        "In your final reply, list the files you changed, the tests you added or ran, and their results.",
      ],
      constraints: [
        "Use only the libraries and APIs this repo already uses. Do not add dependencies.",
        "Keep the output format exactly as the task asks.",
        "Do not print, copy or store secrets, tokens or keys.",
      ],
    },
  };
}
