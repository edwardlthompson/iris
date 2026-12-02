const FIXED_REPLY =
  /\b(reply|respond|answer|say|output|print)\b[^.\n]{0,40}\b(exactly|only|just)\b|\bone word\b|\bdo not use any tools\b/i;
const CHANGE_VERB =
  /\b(fix|add|implement|change|update|refactor|write|create|build|make|remove|rename|debug|edit|replace|move|port|wire|migrate|delete|extract|improve|optimi[sz]e|support|test|cover|set up|configure|hook)\b/i;
const FILE_NAME =
  /\b[\w.-]+\.(ts|tsx|js|jsx|mjs|cjs|java|kt|md|json|css|html|py|rs|go|sh|ps1|ya?ml)\b/i;
const QUESTION_START =
  /^(what|why|how|where|when|which|who|does|do|is|are|was|were|should|explain)\b/i;

/**
 * True for a request to change something in the repo. Questions, fixed-reply instructions
 * ("reply with exactly one word") and bare words are left exactly as typed.
 */
export function isTaskPrompt(text: string): boolean {
  const t = text.trim();
  if (!t || FIXED_REPLY.test(t)) return false;
  if (t.endsWith("?") && QUESTION_START.test(t)) return false;
  return CHANGE_VERB.test(t) || FILE_NAME.test(t);
}
