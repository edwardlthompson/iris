/**
 * Asks a command-line agent for a reply that reads well on a phone. The chat and the live stream show the
 * text as the agent wrote it, so the paragraphs and sections have to come from the agent itself.
 */
export const CLI_REPLY_STYLE =
  "Format your reply for a phone screen: short paragraphs separated by blank lines, a short heading when the reply has several parts, and a bullet list for items. Keep it brief, with no run-on text.";

/** The prompt with the reply-style request added after it. The user's own words stay first. */
export function withReplyStyle(prompt: string): string {
  return `${prompt}\n\n${CLI_REPLY_STYLE}`;
}
