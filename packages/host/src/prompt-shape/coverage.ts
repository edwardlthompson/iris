import type { SectionKey } from "./types.js";

const COVERED: Record<SectionKey, RegExp> = {
  done: /^#+\s*done when\b|\b(done when|acceptance criteria|success criteria|definition of done)\b/im,
  checks:
    /^#+\s*checks\b|\b(test|tests|typecheck|lint|build)\b[^.\n]*\b(pass|passes|green)\b|\b(pass|passes|green)\b[^.\n]*\b(test|tests|typecheck|lint|build)\b/im,
  evidence:
    /^#+\s*evidence\b|\b(show|paste|report|include|list)\b[^.\n]*\b(output|evidence|results?)\b/im,
  constraints:
    /^#+\s*constraints\b|\b(no new|do not add|don't add)\b[^.\n]*\b(librar|dependenc|package)/im,
};

/** Sections the user's text already covers, so shaping leaves them out. */
export function coveredSections(text: string, verifyCommands: string[]): Set<SectionKey> {
  const covered = new Set<SectionKey>();
  for (const key of Object.keys(COVERED) as SectionKey[]) {
    if (COVERED[key].test(text)) covered.add(key);
  }
  if (verifyCommands.some((command) => text.includes(command))) covered.add("checks");
  return covered;
}
