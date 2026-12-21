import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { EXTRA_STARTER_SKILLS } from "./starter-skills-extra.js";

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
      "Plan multi-step research, cross-check primary sources, highlight contradictions, rate reliability, and cite verified URLs.",
    body: `# Deep Researcher\n\n## Workflow\n1. Decompose the question into 3–6 atomic sub-questions with explicit definitions (units, years, scope).\n2. Prefer primary/official sources (government data, peer-reviewed papers, official docs, SEC/filings).\n3. Cross-check every numeric claim across at least two independent sources; record publication dates.\n4. Explicitly flag contradictions, methodology breaks (e.g. inflation base years), or missing data.\n\n## Output Rubric\n- **Executive Summary** (3–5 bullets, concrete numbers).\n- **Structured Data Table** (consistent units, source column).\n- **Contradictions & Caveats** (what remains uncertain).\n- **Verified Citations** (numbered \`[1]\` links with exact URLs).`,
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
  {
    slug: "xlsx",
    description:
      "Read, edit in-place, and build Excel (.xlsx) spreadsheets with structured sheets, real formulas, units, and verified totals.",
    body: `# XLSX Workbooks\n\n## Checklist\n1. Inspect existing \`.xlsx\` sheets, headers, and formulas using \`inspect_document\` before modifying.\n2. Keep numeric cells strictly numeric (no currency strings) so Excel formulas compute cleanly.\n3. Separate raw data tabs from summary/chart tabs; freeze header rows and label units explicitly.\n4. Include \`SUM\`/\`AVERAGE\`/\`GROWTH\` formula checks and verify row counts + totals match source data.\n5. Use \`edit_xlsx_in_place\` when preserving existing workbook formatting, sheets, or formulas.`,
  },
  {
    slug: "pdf",
    description:
      "Read, summarize, annotate, generate, and inspect PDF documents cleanly with OCR/layout caveats.",
    body: `# PDF Documents\n\n## Checklist\n1. Extract text and metadata from existing PDFs via \`inspect_document\`.\n2. If extracted text is empty or garbled, explicitly note a missing OCR text layer instead of guessing.\n3. Generate printable reports via \`create_document (format: pdf)\` with clear heading hierarchy, margins, page breaks, and crisp tables.\n4. Re-read generated PDFs or confirm byte size & page count before claiming completion.`,
  },
  {
    slug: "pptx",
    description:
      "Read, update in-place, and build PowerPoint (.pptx) decks with slide outlines, visual hierarchy, and speaker notes.",
    body: `# PPTX Decks\n\n## Checklist\n1. Inspect existing \`.pptx\` slide-by-slide (incl. notes) with \`inspect_document\`.\n2. Structure one clear takeaway per slide; cap body bullets at <=5 short lines (no wall-of-text slides).\n3. Include concise speaker notes explaining context and data sources.\n4. Verify slide count, title clarity, and zero text overflow before delivery.`,
  },
  {
    slug: "docx",
    description:
      "Read, patch in-place, and author Word (.docx) documents with consistent styles, tables, and action items.",
    body: `# DOCX Documents\n\n## Checklist\n1. Read existing \`.docx\` content via \`inspect_document\` before summarizing or editing.\n2. Put executive summary, key decisions, and open questions at the top.\n3. Use clean heading hierarchy (\`H1\` -> \`H2\` -> \`H3\`), bulleted action items with owners/dates, and properly sized tables.\n4. Preserve existing styles when appending paragraphs in place.`,
  },
  {
    slug: "dataviz",
    description:
      "Choose the right chart type, accessible palette, and clear labels for inline SVG/Canvas visualizations.",
    body: `# Data Visualization (F-005)\n\n1. Match chart type to the question: line for time series, bar for category comparisons, scatter for correlations, and avoid cluttered pie charts (>5 slices).\n2. Use an accessible, high-contrast palette and label axes, units, and key values directly.\n3. Emit clean inline SVG or sandboxed chart blocks.`,
  },
  {
    slug: "verify-ui",
    description:
      "Verify frontend changes with screenshots, console checks, and requirement matching.",
    body: `# Verify UI (F-006)\n\n1. After editing UI files, run the scoped test/lint check first.\n2. Use verify_ui (or Iris remote) to inspect live DOM state, console errors, and layout on Desktop and Android.\n3. Confirm every requested control is visible, interactive, and matches the user ask.`,
  },
  {
    slug: "local-models",
    description:
      "Configure and route local LLMs (Ollama / LM Studio) as zero-cost primaries or fallbacks.",
    body: `# Local Models (F-007)\n\n1. Check installed Ollama/LM Studio models and VRAM fit before selecting a local leg.\n2. Use local models for privacy-sensitive tasks, offline fallback, or high-volume drafts.\n3. Keep cloud frontier legs ready when complex multi-file reasoning is needed.`,
  },
  {
    slug: "pr-steward",
    description: "Monitor pull requests, inspect CI status, and triage GitHub review comments.",
    body: `# PR Steward (F-009)\n\n1. Read PR metadata and review comments via git_helper (review_comments) or gh pr view.\n2. Group feedback by blocker vs. nit, verify each claim against local code, and propose minimal fixes.\n3. Re-run scoped checks before pushing updates.`,
  },
  {
    slug: "routine-builder",
    description:
      "Convert natural-language automation requests into tested cron schedules and event routines.",
    body: `# Routine Builder (F-010)\n\n1. Parse plain-English timing into cron expressions and preview the next 3 run times.\n2. Pick the right trigger kind (schedule, watch, github, file_change, webhook, git, email).\n3. Dry-run or test the prompt once before enabling recurring execution.`,
  },
  {
    slug: "simplify",
    description: "Audit changed code for reuse, simplicity, and cost efficiency, then re-verify.",
    body: `# Simplify (F-011)\n\n1. Inspect recent diffs for duplicated logic, deep nesting, or unnecessary abstractions.\n2. Extract small shared helpers and use early returns while preserving behavior.\n3. Run scoped tests after simplifying to guarantee zero regressions.`,
  },
  {
    slug: "explain-usage",
    description:
      "Explain token spend, model routing choices, and cost breakdowns in plain language.",
    body: `# Explain Usage (F-012)\n\n1. Break down spend by repo, chat, bot, model, and tool using the cost ledger summary.\n2. Highlight top cost drivers (high-turn loops, expensive models, large context).\n3. Suggest concrete savings (Savings/Balanced caps, fast variants, or local models).`,
  },
  {
    slug: "consolidate-memory",
    description: "Merge duplicate memories, fix stale facts, and prune outdated bot or repo notes.",
    body: `# Consolidate Memory (F-013)\n\n1. Review bot memory and repo memory entries for duplicates or contradicted facts.\n2. Merge overlapping notes into single crisp statements and delete stale entries.\n3. Keep only durable preferences, architecture facts, and recurring workflows.`,
  },
  {
    slug: "skill-creator",
    description: "Author clean SKILL.md packages, test trigger matching, and refine instructions.",
    body: `# Skill Creator (F-014)\n\n1. Write concise YAML frontmatter (name, description with clear WHEN triggers) and actionable steps.\n2. Save under ~/.iris/skills/<slug>/SKILL.md via save_skill.\n3. Verify discovery via skills_list and test with a realistic prompt.`,
  },
  {
    slug: "browser-task",
    description:
      "Automate form fills and data extraction while handing logins/payments cleanly to the owner.",
    body: `# Browser Task (F-015)\n\n1. Navigate and inspect page structure with browser_action before clicking or filling.\n2. Respect network/domain allowlists at all times.\n3. Pause and hand control to the owner whenever authentication, CAPTCHA, or payment is required.`,
  },
  {
    slug: "workspace-docs",
    description:
      "Read and draft across Google/Thunderbird/ICS workspace connectors with approval gates.",
    body: `# Workspace Docs & Mail (F-016)\n\n1. Read mail, calendar events, and notes via configured workspace connectors.\n2. Summarize key action items and draft replies without sending external messages without approval.\n3. Cite message/event timestamps accurately.`,
  },
  {
    slug: "computer-use",
    description:
      "Inspect and drive connected Desktop/Android UI safely through sanctioned Iris remote actions.",
    body: `# Computer Use via Iris Remote\n\n## Safety & Workflow\n1. Prefer sanctioned Iris remote actions (\`ui_snapshot\`, \`ui_click\`, \`ui_fill\`, \`ui_extract\`) over raw OS input.\n2. Confirm target node (\`desktop\` vs \`android\`) and current screen state before clicking.\n3. Never bypass auth prompts, CAPTCHAs, or OS permission dialogs.\n4. Re-snapshot after actions to verify state changed as expected.`,
  },
  ...EXTRA_STARTER_SKILLS,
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
