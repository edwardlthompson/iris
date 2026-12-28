/**
 * Clean-room built-in coding context overlays (inspired by affaan-m/ECC contexts).
 * Lets coding turns shift priorities cleanly between active implementation, research, and review.
 */

export type BuiltinContextModeId = "dev" | "research" | "review";

export type ContextModeProfile = {
  id: BuiltinContextModeId;
  label: string;
  focus: string;
  priorities: readonly string[];
  favoredTools: readonly string[];
  rules: readonly string[];
};

export const BUILTIN_CONTEXT_MODES: Readonly<Record<BuiltinContextModeId, ContextModeProfile>> =
  Object.freeze({
    dev: {
      id: "dev",
      label: "Development",
      focus: "Active implementation and shipping working, tested changes.",
      priorities: ["Make it work", "Verify with scoped tests", "Keep diffs minimal and clean"],
      favoredTools: ["edit_file", "write_file", "run_command"],
      rules: [
        "Implement the smallest clean diff first, then summarize briefly.",
        "Run scoped tests/lint/typecheck before reporting completion.",
        "Keep commits atomic and avoid unrelated refactors.",
      ],
    },
    research: {
      id: "research",
      label: "Research",
      focus: "Read-only exploration and evidence gathering before changing code.",
      priorities: [
        "Understand requirements and existing code",
        "Verify hypotheses with primary sources",
        "Summarize findings before recommending edits",
      ],
      favoredTools: ["read_file", "search", "web_search"],
      rules: [
        "Do not modify source files until the plan or root cause is clear.",
        "Report exact file paths, line numbers, and verified sources.",
        "Lead with findings, then concrete next-step recommendations.",
      ],
    },
    review: {
      id: "review",
      label: "Review",
      focus: "Code, security, regression, and maintainability audit.",
      priorities: [
        "Correctness and edge cases",
        "Security (injection, auth, secrets, CSP)",
        "Performance, readability, and test coverage",
      ],
      favoredTools: ["read_file", "git_diff", "run_command"],
      rules: [
        "Group findings by file, ordered highest severity first (critical > high > medium > low).",
        "Pair every finding with a minimal concrete fix, not just commentary.",
        "Check newly added lines for leftover debug logs, hardcoded secrets, and missing tests.",
      ],
    },
  });

export function resolveContextMode(id: string | undefined): ContextModeProfile | null {
  if (!id) return null;
  const key = id.trim().toLowerCase() as BuiltinContextModeId;
  return BUILTIN_CONTEXT_MODES[key] ?? null;
}

export function formatContextModeOverlay(mode: ContextModeProfile): string {
  return [
    `[Context Mode: ${mode.label}]`,
    `Focus: ${mode.focus}`,
    `Priorities: ${mode.priorities.join(" -> ")}`,
    `Favored tools: ${mode.favoredTools.join(", ")}`,
    ...mode.rules.map((r) => `- ${r}`),
  ].join("\n");
}
