import type { PromptFamily } from "./types.js";

const KEYWORDS: Array<[PromptFamily, string]> = [
  ["claude", "claude"],
  ["gemini", "gemini"],
  ["gpt", "gpt"],
  ["grok", "grok"],
];

/**
 * The family a prompt goes to, read from the ladder id and label (`ag:flash` is labelled Gemini
 * Flash). A model that names no known family gets the generic rules.
 */
export function familyOf(...names: string[]): PromptFamily {
  const text = names.join(" ").toLowerCase();
  for (const [family, word] of KEYWORDS) {
    if (text.includes(word)) return family;
  }
  return "generic";
}
