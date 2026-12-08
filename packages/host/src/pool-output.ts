const ANSI_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");
const ERROR_LINE_RE = /error|fail|exception|warn|syntaxerror|typeerror|✕|×|FAIL/i;

/** Strip ANSI noise and compress oversized tool/command output while keeping errors & tail intact. */
export function compressToolOutput(toolName: string, raw: string, maxChars = 6000): string {
  const clean = String(raw || "")
    .replace(ANSI_RE, "")
    .replace(/\r/g, "");
  if (clean.length <= maxChars) return clean;

  const lines = clean.split("\n");
  if (lines.length <= 80 || toolName === "read_file") {
    return `${clean.slice(0, maxChars)}\n…[${clean.length - maxChars} chars truncated]`;
  }

  const head = lines.slice(0, 25);
  const tailStart = Math.max(25, lines.length - 45);
  const middle = lines
    .slice(25, tailStart)
    .filter((l) => ERROR_LINE_RE.test(l))
    .slice(0, 40);
  const tail = lines.slice(tailStart);
  const omitted = Math.max(0, tailStart - 25 - middle.length);

  const parts = [...head];
  if (middle.length) {
    parts.push(`…[${omitted} non-error lines omitted]…`, ...middle);
  } else if (omitted > 0) {
    parts.push(`…[${omitted} lines omitted]…`);
  }
  parts.push(...tail);
  const joined = parts.join("\n");
  return joined.length <= maxChars
    ? joined
    : `${joined.slice(0, maxChars)}\n…[${joined.length - maxChars} chars truncated]`;
}
