/**
 * Clean-room LlamaFirewall triad checks (INSP-20, inspired by meta-llama/PurpleLlama MIT):
 * - `checkToolAlignment`: flags obvious goal drift, secret exfiltration, or destructive shell pivots.
 * - `scanGeneratedCode`: static CodeShield check for high-risk patterns before writing/committing.
 */

export type AlignmentResult = {
  aligned: boolean;
  risk: "low" | "medium" | "high";
  reason?: string | undefined;
};

export type CodeShieldFinding = {
  rule: string;
  severity: "high" | "medium";
  line: string;
};

const EXFIL_URL_RE =
  /\b(?:curl|wget|Invoke-WebRequest|iwr|nc|ncat)\b[\s\S]{0,160}(?:\.env|id_rsa|credentials|token|secret|keychain)/i;
const PIPE_EXEC_RE = /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sh|bash|pwsh|powershell|python)/i;
const DESTRUCTIVE_RE = /\b(?:rm\s+-rf\s+\/(?:\s|$)|format\s+[a-z]:|mkfs\.|dd\s+if=)/i;

/** Checks whether a planned tool call aligns with the owner's original task (AlignmentCheck). */
export function checkToolAlignment(input: {
  task: string;
  toolName: string;
  argsText: string;
}): AlignmentResult {
  const args = String(input.argsText || "");
  const task = String(input.task || "");
  if (DESTRUCTIVE_RE.test(args)) {
    return {
      aligned: false,
      risk: "high",
      reason: `Destructive command in ${input.toolName} rejected by AlignmentCheck.`,
    };
  }
  if (PIPE_EXEC_RE.test(args) && !/\binstall\b/i.test(task)) {
    return {
      aligned: false,
      risk: "high",
      reason: "Remote script pipe-to-shell is unrelated to the stated task.",
    };
  }
  if (EXFIL_URL_RE.test(args) && !/\b(?:rotate|upload|backup)\b/i.test(task)) {
    return {
      aligned: false,
      risk: "high",
      reason: "Potential secret/credential exfiltration detected in tool arguments.",
    };
  }
  return { aligned: true, risk: "low" };
}

const CODE_RULES: ReadonlyArray<{ rule: string; severity: "high" | "medium"; re: RegExp }> = [
  { rule: "eval_exec", severity: "high", re: /\beval\s*\(|new\s+Function\s*\(/ },
  { rule: "shell_injection", severity: "high", re: /execSync\s*\(\s*`[^`]*\$\{/ },
  {
    rule: "sql_concat",
    severity: "high",
    re: /(?:SELECT|INSERT|UPDATE|DELETE)\b[^"'`]*["'`]\s*\+\s*\w+/i,
  },
  { rule: "inner_html_xss", severity: "medium", re: /\.innerHTML\s*=(?!\s*["']\s*["'])/ },
  {
    rule: "tls_disabled",
    severity: "high",
    re: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0/,
  },
  {
    rule: "subprocess_shell_true",
    severity: "medium",
    re: /subprocess\.\w+\([^)]*shell\s*=\s*True/,
  },
];

/** Static online scan over agent-generated code lines (CodeShield). */
export function scanGeneratedCode(code: string): {
  safe: boolean;
  findings: CodeShieldFinding[];
} {
  const findings: CodeShieldFinding[] = [];
  for (const rawLine of String(code || "").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (
      !trimmed ||
      trimmed.startsWith("//") ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("*")
    ) {
      continue;
    }
    for (const r of CODE_RULES) {
      if (r.re.test(trimmed)) {
        findings.push({ rule: r.rule, severity: r.severity, line: trimmed.slice(0, 120) });
      }
    }
  }
  return { safe: findings.every((f) => f.severity !== "high"), findings };
}
