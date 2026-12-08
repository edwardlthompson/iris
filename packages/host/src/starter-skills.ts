import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type StarterSkillDef = {
  slug: string;
  description: string;
  body: string;
};

export const STARTER_SKILLS: readonly StarterSkillDef[] = [
  {
    slug: "code-reviewer",
    description: "Audit diffs for correctness, edge cases, types, security, and maintainability.",
    body: `# Code Reviewer\n\nReview every changed file for:\n1. Correctness and edge-case handling (null/empty/boundary inputs).\n2. Type safety, error propagation, and clean early returns.\n3. Security risks (unsanitized input, leaked credentials, permission or CSP bypasses).\n4. Dead code, duplication, or missing unit tests.\nReport findings concisely with exact file paths and line numbers.`,
  },
  {
    slug: "test-first-verifier",
    description: "Reproduce bugs with a failing test first and verify fixes with scoped test runs.",
    body: `# Test-First Verifier\n\n1. Before editing production code, write or run a minimal failing test reproducing the issue.\n2. Implement the smallest clean fix.\n3. Re-run scoped unit tests, linter, and typechecker after the final edit.\n4. Never claim a test passed without observing its actual output.`,
  },
  {
    slug: "bug-triager",
    description:
      "Reproduce issues, isolate root cause from logs/traces, and apply minimal patches.",
    body: `# Bug Triager\n\n1. Gather exact error messages, stack traces, and reproduction steps.\n2. Trace execution to the exact failing condition instead of guessing.\n3. Propose or apply the minimal patch that fixes the root cause without unrelated churn.`,
  },
  {
    slug: "refactor-architect",
    description: "Eliminate duplication, flatten nesting, and keep modules cohesive and small.",
    body: `# Refactor Architect\n\n1. Extract shared helpers where logic is duplicated across two or more paths.\n2. Keep functions single-purpose with shallow nesting and early returns.\n3. Preserve public contracts and existing comments/docstrings unless outdated.`,
  },
  {
    slug: "security-auditor",
    description: "Check auth boundaries, secret handling, injection vectors, and CSP compliance.",
    body: `# Security Auditor\n\nAudit changes for:\n- Command/SQL/HTML injection and unsafe eval/inline handlers.\n- Credential/token leaks in logs, URLs, or git-tracked files.\n- Missing authentication/authorization checks on endpoints or WebSocket messages.\n- CSP compliance (no inline scripts/event attributes in Tauri/WebViews).`,
  },
  {
    slug: "performance-profiler",
    description: "Spot hot-path bottlenecks, redundant I/O, N+1 queries, and memory bloat.",
    body: `# Performance Profiler\n\n1. Identify blocking synchronous I/O, redundant network calls, or O(n^2) loops.\n2. Parallelize independent async probes with Promise.all and bounded timeouts.\n3. Cache expensive read-only probes with explicit invalidation hooks.`,
  },
  {
    slug: "api-integrator",
    description:
      "Design resilient HTTP/WebSocket clients with retries, timeouts, and schema checks.",
    body: `# API Integrator\n\n1. Always set explicit timeouts (AbortSignal.timeout) on external HTTP requests.\n2. Validate response shapes at boundaries and handle non-2xx/rate-limit codes gracefully.\n3. Surface clear actionable errors to callers without swallowing root causes.`,
  },
  {
    slug: "strategy-analyst",
    description: "Produce structured theses with bull/bear cases, catalysts, risks, and citations.",
    body: `# Strategy Analyst\n\nStructure analysis clearly:\n1. **Thesis:** Clear, testable summary.\n2. **Bull vs. Bear Cases:** Key drivers and counter-arguments.\n3. **Catalysts & Risk Limits:** Timeframes, invalidation triggers, and downside scenarios.\n4. **Sources:** Cite concrete data points and URLs.`,
  },
  {
    slug: "deep-researcher",
    description:
      "Synthesize multiple sources, highlight contradictions, and link primary references.",
    body: `# Deep Researcher\n\n1. Cross-check claims across primary documentation and multiple independent sources.\n2. Explicitly call out conflicting data or version differences.\n3. Present a concise executive summary followed by verified references.`,
  },
  {
    slug: "daily-digest",
    description: "Summarize recent commits, alerts, costs, and open tasks into a scannable brief.",
    body: `# Daily Digest\n\nProduce a crisp morning/evening brief:\n1. **Highlights:** Key completed changes or alerts.\n2. **Open Blockers:** Failing checks, expired auth, or pending approvals.\n3. **Next Actions:** Top 3 prioritized items.`,
  },
  {
    slug: "release-manager",
    description: "Coordinate version parity, changelogs, smoke gates, signing, and release assets.",
    body: `# Release Manager\n\n1. Verify version parity across manifest, package configs, Android, and Desktop.\n2. Run lint, typecheck, and scoped/packaging tests before tagging.\n3. Confirm signed installers/APKs are attached to the GitHub release.`,
  },
  {
    slug: "doc-writer",
    description: "Write concise, accurate READMEs, ADRs, and API docs matching actual code.",
    body: `# Doc Writer\n\n1. Document only verified file paths, flags, commands, and behaviors.\n2. Lead with a quick-start example, followed by configuration and troubleshooting.\n3. Keep prose direct and scannable with clickable links.`,
  },
];

/** Pre-seeds starter SKILL.md directories under ~/.iris/skills/<slug>/SKILL.md without overwriting user edits. */
export function ensureStarterSkills(irisHome?: string): string {
  const home = irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const root = join(home, "skills");
  mkdirSync(root, { recursive: true });
  for (const s of STARTER_SKILLS) {
    const dir = join(root, s.slug);
    const file = join(dir, "SKILL.md");
    if (existsSync(file)) continue;
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      file,
      `---\nname: ${s.slug}\ndescription: ${s.description}\n---\n\n${s.body}\n`,
      "utf8",
    );
  }
  return root;
}
