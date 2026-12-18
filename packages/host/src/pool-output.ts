const ANSI_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");
const ERROR_LINE_RE = /error|fail|exception|warn|syntaxerror|typeerror|✕|×|FAIL/i;

/**
 * What a command run keeps of its output: the start, and a rolling end. The end holds the summary and the failures,
 * so a run that prints more than fits must not lose it. Keeping only the first characters hid which check failed.
 */
export class OutputCapture {
  private head = "";
  private tail = "";
  private dropped = 0;

  constructor(
    private readonly headChars = 4_000,
    private readonly tailChars = 12_000,
  ) {}

  push(text: string): void {
    let rest = text;
    if (this.head.length < this.headChars) {
      const take = rest.slice(0, this.headChars - this.head.length);
      this.head += take;
      rest = rest.slice(take.length);
    }
    if (!rest) return;
    this.tail += rest;
    if (this.tail.length > this.tailChars) {
      this.dropped += this.tail.length - this.tailChars;
      this.tail = this.tail.slice(this.tail.length - this.tailChars);
    }
  }

  /** Everything kept, with a marker where output was left out. */
  text(): string {
    return this.dropped
      ? `${this.head}\n[… ${this.dropped} characters left out …]\n${this.tail}`
      : this.head + this.tail;
  }
}

/** Keeps the start and the end of a long text. The end of a command's output is its summary, so it must survive. */
export function clipOutput(text: string, max: number, headShare = 0.35): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * headShare);
  const tail = max - head;
  return `${text.slice(0, head)}\n[… ${text.length - max} characters left out …]\n${text.slice(text.length - tail)}`;
}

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
