/**
 * Clean Markdown extraction (`crawl4ai`-style) & structured accessibility snapshot formatter
 * (`playwright-mcp`-style) for lower-token, higher-signal browsing and research (INSP-31).
 */

export function htmlToCleanMarkdown(html: string, maxChars = 6_000): string {
  const stripped = String(html || "")
    .replace(
      /<(?:script|style|noscript|svg|nav|footer|header|aside)\b[^>]*>[\s\S]*?<\/(?:script|style|noscript|svg|nav|footer|header|aside)>/gi,
      " ",
    )
    .replace(
      /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi,
      (_m, lvl, inner) => `\n${"#".repeat(Number(lvl))} ${inner}\n`,
    )
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1")
    .replace(/<(?:p|div|br|tr)[^>]*>/gi, "\n")
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return stripped.slice(0, maxChars);
}

export type A11yNode = {
  role: string;
  name?: string | undefined;
  value?: string | undefined;
  children?: readonly A11yNode[] | undefined;
};

/** Formats a compact Playwright-MCP-style accessibility tree snapshot for LLM tool loops. */
export function formatA11ySnapshot(root: A11yNode, maxLines = 120): string {
  const lines: string[] = [];
  const walk = (node: A11yNode, depth: number) => {
    if (lines.length >= maxLines) return;
    const indent = "  ".repeat(depth);
    const label = node.name ? ` "${node.name.replace(/\s+/g, " ").trim().slice(0, 80)}"` : "";
    const val = node.value ? ` = "${node.value.slice(0, 60)}"` : "";
    lines.push(`${indent}- ${node.role}${label}${val}`);
    for (const child of node.children ?? []) walk(child, depth + 1);
  };
  walk(root, 0);
  return lines.join("\n");
}
