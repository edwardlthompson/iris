/**
 * Removes what should never leave the machine in an error report: keys, tokens and passwords, email addresses, the
 * name of the user's folder, network addresses and secrets in URLs. The rules and placeholders are the ones in
 * scripts/lib/privacy_report_sanitize.py, which the Build Plan names for error reports, plus the `sk-` key prefix that
 * Iris's own providers use. The phone keeps the same list in apps/phone/www/error-report.js.
 */
const RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    "<redacted-secret>",
  ],
  [/\b(?:ghp|gho|github_pat)_[A-Za-z0-9_]+/g, "<redacted-secret>"],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, "<redacted-secret>"],
  [/Bearer\s+\S+/gi, "<redacted-secret>"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "<redacted-secret>"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "<redacted-secret>"],
  [
    /(?:api[_-]?key|access[_-]?token|token|password|store[_-]?password|key[_-]?password|secret|authorization)\s*[:=]\s*\S+/gi,
    "<redacted-secret>",
  ],
  [
    /\b(--?(?:ks-pass|key-pass|storepass|keypass))\s+(?:pass:|env:|file:)?\S+/gi,
    "$1 <redacted-secret>",
  ],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<redacted-email>"],
  [/C:\\Users\\[^\\]+\\/gi, "<redacted-home>"],
  [/\/(?:home|Users)\/[^/\s]+\//g, "<redacted-home>/"],
  [/\\\\[^\\\s]+\\[^\\\s]+\\/g, "<redacted-unc>"],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "<redacted-ip>"],
  [/\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/gi, "<redacted-ip>"],
  [/([?&])(token|key|code|access_token)=[^&\s]+/gi, "$1$2=<redacted-secret>"],
];

/** Redacts one piece of diagnostic text. `home`, when given, is the exact home folder to replace. */
export function redactDiagnostic(text: unknown, home?: string): string {
  let out = String(text ?? "");
  if (home) out = out.split(home).join("<redacted-home>");
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
  return out;
}
