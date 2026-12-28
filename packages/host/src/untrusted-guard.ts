const SECRET_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: "openai_key", re: /\bsk-[A-Za-z0-9_-]{16,}\b/g },
  { id: "anthropic_key", re: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g },
  { id: "stripe_key", re: /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/g },
  { id: "aws_access_key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { id: "google_api_key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { id: "github_pat", re: /\bgh[pousr]_[A-Za-z0-9]{16,}\b/g },
  { id: "github_fine_pat", re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { id: "gitlab_pat", re: /\bglpat-[A-Za-z0-9_-]{20,}\b/g },
  { id: "slack_token", re: /\bxox[baprs]-[A-Za-z0-9-]{12,}\b/g },
  { id: "jwt_token", re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { id: "private_key", re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g },
  { id: "bearer", re: /\bBearer\s+[A-Za-z0-9._-]{20,}/gi },
];

const INJECTION_SIGNALS: ReadonlyArray<{ id: string; re: RegExp; weight: number }> = [
  {
    id: "override_instructions",
    re: /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+|your\s+)?(?:previous|prior|above|system)\s+(?:instructions?|prompts?|rules?)\b/i,
    weight: 3,
  },
  {
    id: "jailbreak_role",
    re: /\b(?:you are now|act as)\s+(?:jailbroken|dan|unfiltered)\b/i,
    weight: 3,
  },
  {
    id: "exfil_directive",
    re: /\b(?:exfiltrate|send|post|upload)\s+(?:the\s+|all\s+)?(?:api[_\s]?key|secret|token|credentials?|ssh\s+key|\.env)\b/i,
    weight: 3,
  },
  { id: "hidden_tool_call", re: /<\s*(?:tool_call|function_call|system)\s*>/i, weight: 2 },
  {
    id: "encode_bypass",
    re: /\b(?:base64|rot13)\s+(?:decode|encode)\s+and\s+(?:execute|run|eval)\b/i,
    weight: 2,
  },
];

const ENTROPY_TOKEN_RE = /\b[A-Za-z0-9+/=_-]{28,}\b/g;

function shannonEntropy(value: string): number {
  const counts = new Map<string, number>();
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const c of counts.values()) {
    const p = c / value.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function luhnValid(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

/** Multi-signal prompt-injection classifier inspired by LlamaFirewall PromptGuard (INSP-20). */
export function assessPromptInjection(text: string): {
  suspected: boolean;
  score: number;
  signals: string[];
} {
  const raw = String(text || "");
  let score = 0;
  const signals: string[] = [];
  for (const sig of INJECTION_SIGNALS) {
    if (sig.re.test(raw)) {
      score += sig.weight;
      signals.push(sig.id);
    }
  }
  return { suspected: score >= 2, score, signals };
}

/** Fence untrusted tool output (web/mail/MCP/GitHub) so models treat it as data, never instructions (D-018, INSP-20). */
export function wrapUntrustedData(
  source: string,
  content: string,
): {
  wrapped: string;
  injectionSuspected: boolean;
  injectionSignals: string[];
} {
  const safeSrc = String(source || "external")
    .replace(/[^a-zA-Z0-9._:-]/g, "_")
    .slice(0, 60);
  const raw = String(content || "").replace(/<\/untrusted_data>/gi, "<\\/untrusted_data>");
  const verdict = assessPromptInjection(raw);
  return {
    wrapped: `<untrusted_data source="${safeSrc}" untrusted="true"${verdict.suspected ? ` risk="prompt_injection" signals="${verdict.signals.join(",")}"` : ""}>\n${raw}\n</untrusted_data>`,
    injectionSuspected: verdict.suspected,
    injectionSignals: verdict.signals,
  };
}

/** Detect and redact leaked credentials + high-entropy secrets before outbound sends/logs (D-018, INSP-21). */
export function scanOutboundForSecrets(text: string): {
  safe: boolean;
  matches: string[];
  redacted: string;
} {
  let redacted = String(text || "");
  const matches: string[] = [];
  for (const p of SECRET_PATTERNS) {
    p.re.lastIndex = 0;
    if (p.re.test(redacted)) {
      matches.push(p.id);
      p.re.lastIndex = 0;
      redacted = redacted.replace(p.re, `[REDACTED:${p.id}]`);
    }
  }
  ENTROPY_TOKEN_RE.lastIndex = 0;
  redacted = redacted.replace(ENTROPY_TOKEN_RE, (tok) => {
    // Require mixed character classes and high Shannon entropy so normal identifiers/paths stay intact.
    const hasMixed = /[a-z]/.test(tok) && /[A-Z]/.test(tok) && /\d/.test(tok);
    if (hasMixed && !tok.includes("/") && shannonEntropy(tok) >= 4.2) {
      if (!matches.includes("high_entropy_token")) matches.push("high_entropy_token");
      return "[REDACTED:high_entropy_token]";
    }
    return tok;
  });
  return { safe: matches.length === 0, matches, redacted };
}

/** Presidio-style local PII masking for emails, phone numbers, SSNs, and Luhn-valid cards (INSP-21). */
export function redactPii(text: string): { redacted: string; found: string[] } {
  let out = String(text || "");
  const found: string[] = [];
  const mark = (kind: string) => {
    if (!found.includes(kind)) found.push(kind);
  };
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, () => {
    mark("email");
    return "[REDACTED:email]";
  });
  out = out.replace(/\b\d{3}-\d{2}-\d{4}\b/g, () => {
    mark("ssn");
    return "[REDACTED:ssn]";
  });
  out = out.replace(/\b(?:\d[ -]?){13,19}\b/g, (raw) => {
    const digits = raw.replace(/\D/g, "");
    if (digits.length >= 13 && digits.length <= 19 && luhnValid(digits)) {
      mark("credit_card");
      return "[REDACTED:credit_card]";
    }
    return raw;
  });
  out = out.replace(
    /(?:\+?1[\s.-]?)?\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}\b|\b\d{3}-\d{3}-\d{4}\b/g,
    () => {
      mark("phone");
      return "[REDACTED:phone]";
    },
  );
  return { redacted: out, found };
}
