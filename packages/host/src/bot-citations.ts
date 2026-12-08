const URL_RE = /https?:\/\/[^\s<>"')\]`]+/gi;

/**
 * Extract verified https URLs from tool steps/outputs and append a Sources footer to bot
 * replies when the reply doesn't already link them.
 */
export function appendVerifiedCitations(replyText: string, toolOutputs: string[]): string {
  const found = new Set<string>();
  for (const chunk of toolOutputs) {
    for (const m of String(chunk || "").matchAll(URL_RE)) {
      const clean = m[0].replace(/[.,;:!?]+$/, "");
      if (clean.startsWith("https://") || clean.startsWith("http://")) found.add(clean);
    }
  }
  if (!found.size) return replyText;

  const missing: string[] = [];
  for (const url of found) {
    if (!replyText.includes(url)) {
      try {
        const host = new URL(url).hostname.replace(/^www\./, "");
        missing.push(`- [${host}](${url})`);
      } catch {
        missing.push(`- ${url}`);
      }
    }
    if (missing.length >= 6) break;
  }
  if (!missing.length) return replyText;
  return `${replyText.trim()}\n\n**Sources:**\n${missing.join("\n")}`;
}
