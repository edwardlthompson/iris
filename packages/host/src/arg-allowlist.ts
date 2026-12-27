/**
 * Strict argument-level command allowlist matching (S93-12 / brief S92-12).
 * Rejects shell chaining, pipes, redirection, and substitution so compound commands never pass as prefixes.
 * Pattern adapted from sohrabTT/local-agent-guard (MIT, commit 356a27a6ae8c44f550064b70107a63e8b12753f3; see NOTICE).
 */

export type AllowlistRule = readonly string[];

export type AllowlistDecision =
  | { allowed: true; argv: string[] }
  | {
      allowed: false;
      reason: "empty" | "compound_or_metachar" | "unclosed_quote" | "not_allowlisted";
    };

const SHELL_META = /&&|\|\||[;|&`<>()\r\n]|\$\(/;

/** True when a command string contains shell chaining, piping, substitution, redirection, or newlines. */
export function hasShellMetacharacters(cmd: string): boolean {
  return SHELL_META.test(cmd);
}

/** Tokenizes a single simple command with single/double quote support. Refuses metacharacters and unclosed quotes. */
export function tokenizeSimpleCommand(
  cmd: string,
):
  | { ok: true; argv: string[] }
  | { ok: false; reason: "empty" | "compound_or_metachar" | "unclosed_quote" } {
  const trimmed = cmd.trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  if (hasShellMetacharacters(trimmed)) return { ok: false, reason: "compound_or_metachar" };

  const argv: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  let inToken = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (inToken) {
        argv.push(current);
        current = "";
        inToken = false;
      }
      continue;
    }
    current += ch;
    inToken = true;
  }
  if (quote !== null) return { ok: false, reason: "unclosed_quote" };
  if (inToken) argv.push(current);
  return argv.length ? { ok: true, argv } : { ok: false, reason: "empty" };
}

/** Evaluates a command against an exact argv allowlist (never prefix matching). */
export function evaluateAllowlist(
  cmd: string,
  allowlist: readonly AllowlistRule[],
): AllowlistDecision {
  const parsed = tokenizeSimpleCommand(cmd);
  if (!parsed.ok) return { allowed: false, reason: parsed.reason };
  const hit = allowlist.find(
    (rule) =>
      rule.length === parsed.argv.length && rule.every((part, idx) => part === parsed.argv[idx]),
  );
  if (!hit) return { allowed: false, reason: "not_allowlisted" };
  return { allowed: true, argv: [...hit] };
}

/** Returns exact argv when allowlisted, or `null` when disallowed or compound. */
export function matchAllowlistedArgs(
  cmd: string,
  allowlist: readonly AllowlistRule[],
): string[] | null {
  const decision = evaluateAllowlist(cmd, allowlist);
  return decision.allowed ? decision.argv : null;
}
