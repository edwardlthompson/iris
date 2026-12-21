/**
 * Email OTP / 2FA code extractor for approval-gated `secure_fill` flows (B-019, #130).
 * Never stores codes on disk or logs matched digits.
 */
export interface OtpEmailCandidate {
  subject: string;
  body: string;
  from?: string;
  receivedAt?: number;
}

export interface ExtractedOtp {
  code: string;
  confidence: "high" | "medium";
  source: "subject" | "body";
}

const CONTEXT_RE =
  /(?:verification|verify|security|login|sign[- ]?in|one[- ]?time|otp|2fa|passcode|confirmation|auth(?:entication)?)\s*(?:code|pin|token|password|number)?/i;

const TOKEN_RE = /\b(\d{4,8})\b/g;

function looksLikeYearOrDate(code: string, text: string, idx: number): boolean {
  if (/^(?:19|20)\d{2}$/.test(code)) {
    const around = text.slice(Math.max(0, idx - 8), idx + code.length + 8);
    if (!/(?:code|otp|pin|verify|verification|passcode)/i.test(around)) return true;
  }
  const before = text.slice(Math.max(0, idx - 2), idx);
  if (before.endsWith("$") || before.endsWith("€") || before.endsWith("£")) return true;
  return false;
}

export function extractOtpCodeFromEmail(
  email: OtpEmailCandidate,
  opts: { domainHint?: string } = {},
): ExtractedOtp | null {
  const from = String(email.from || "").toLowerCase();
  if (opts.domainHint) {
    const hint = opts.domainHint.toLowerCase().replace(/^www\./, "");
    if (from && !from.includes(hint)) return null;
  }
  const sources: Array<{ name: "subject" | "body"; text: string }> = [
    { name: "subject", text: String(email.subject || "") },
    { name: "body", text: String(email.body || "") },
  ];
  let best: { code: string; score: number; source: "subject" | "body" } | null = null;
  for (const s of sources) {
    const hasCtx = CONTEXT_RE.test(s.text);
    TOKEN_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TOKEN_RE.exec(s.text)) !== null) {
      const code = m[1]!;
      const idx = m.index;
      if (looksLikeYearOrDate(code, s.text, idx)) continue;
      let score = 0;
      if (code.length === 6) score += 3;
      else if (code.length === 4 || code.length === 8) score += 2;
      else score += 1;
      if (s.name === "subject") score += 2;
      if (hasCtx) score += 3;
      const windowText = s.text.slice(Math.max(0, idx - 48), idx + code.length + 24);
      if (CONTEXT_RE.test(windowText)) score += 4;
      if (score >= 5 && (!best || score > best.score)) {
        best = { code, score, source: s.name };
      }
    }
  }
  if (!best) return null;
  return {
    code: best.code,
    confidence: best.score >= 9 ? "high" : "medium",
    source: best.source,
  };
}
