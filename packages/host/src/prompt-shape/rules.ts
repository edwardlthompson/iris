import { claudeRules } from "./rules-claude.js";
import { genericRules } from "./rules-generic.js";
import { geminiRules } from "./rules-gemini.js";
import { gptRules } from "./rules-gpt.js";
import type { FamilyRules, PromptFamily, RuleContext } from "./types.js";

const BY_FAMILY: Record<PromptFamily, (ctx: RuleContext) => FamilyRules> = {
  claude: claudeRules,
  gpt: gptRules,
  gemini: geminiRules,
  // No official Grok Build prompting guide was found, so Grok gets the generic rules.
  grok: genericRules,
  generic: genericRules,
};

export function rulesFor(family: PromptFamily, ctx: RuleContext): FamilyRules {
  return BY_FAMILY[family](ctx);
}
