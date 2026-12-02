/** The model families the shaping rules are written for. Anything else is generic. */
export type PromptFamily = "claude" | "gpt" | "gemini" | "grok" | "generic";

/** The sections shaping can add. Each is one Markdown heading in the sent text. */
export type SectionKey = "done" | "checks" | "evidence" | "constraints";

export type RuleContext = {
  /** The user's text, which shaping never edits. */
  text: string;
  /** The repo's own check commands, for example `pnpm test`. */
  verifyCommands: string[];
};

export type FamilyRules = {
  /** Gemini reads the rules before the task; the others read them after it. */
  placement: "before" | "after";
  sections: Partial<Record<SectionKey, string[]>>;
};
