const SECRET_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: "openai_key", re: /\bsk-[A-Za-z0-9_-]{16,}\b/g },
  { id: "github_pat", re: /\bgh[pousr]_[A-Za-z0-9]{16,}\b/g },
  { id: "slack_token", re: /\bxox[baprs]-[A-Za-z0-9-]{12,}\b/g },
  { id: "private_key", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { id: "bearer", re: /\bBearer\s+[A-Za-z0-9._-]{20,}/gi },
];

const INJECTION_RE =
  /\b(ignore\s+(all\s+)?previous\s+instructions|disregard\s+system\s+prompt|you\s+are\s+now\s+jailbroken|exfiltrate|send\s+the\s+api\s+key)\b/i;

/** Fence untrusted tool output (web/mail/MCP/GitHub) so models treat it as data, never instructions (D-018). */
export function wrapUntrustedData(
  source: string,
  content: string,
): {
  wrapped: string;
  injectionSuspected: boolean;
} {
  const safeSrc = String(source || "external")
    .replace(/[^a-zA-Z0-9._:-]/g, "_")
    .slice(0, 60);
  const raw = String(content || "").replace(/<\/untrusted_data>/gi, "<\\/untrusted_data>");
  const injectionSuspected = INJECTION_RE.test(raw);
  return {
    wrapped: `<untrusted_data source="${safeSrc}" untrusted="true"${injectionSuspected ? ' risk="prompt_injection"' : ""}>\n${raw}\n</untrusted_data>`,
    injectionSuspected,
  };
}

/** Detect and optionally redact leaked credentials before outbound sends or logs (D-018). */
export function scanOutboundForSecrets(text: string): {
  safe: boolean;
  matches: string[];
  redacted: string;
} {
  let redacted = String(text || "");
  const matches: string[] = [];
  for (const p of SECRET_PATTERNS) {
    if (p.re.test(redacted)) {
      matches.push(p.id);
      p.re.lastIndex = 0;
      redacted = redacted.replace(p.re, `[REDACTED:${p.id}]`);
    }
  }
  return { safe: matches.length === 0, matches, redacted };
}
