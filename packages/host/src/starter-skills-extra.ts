import type { StarterSkillDef } from "./starter-skills.js";

/** All 32 recommended F2 skills across Code Bot, Chat/Research, Schedule/Ops, and Image Studio. */
export const EXTRA_STARTER_SKILLS: readonly StarterSkillDef[] = [
  // --- Code Bot & Engineering (10) ---
  {
    slug: "ci-autofix",
    description:
      "Pull failing GitHub Actions / GitLab CI logs, reproduce locally, apply minimal fix, verify tests, and draft PR comment.",
    body: `# CI Autofix\n\n1. Inspect failing CI runs with \`gh run view --log-failed\` (or GitLab job logs).\n2. Isolate the exact failing command, test, or lint rule and reproduce locally.\n3. Apply the minimal patch fixing root cause without unrelated churn.\n4. Re-run scoped checks and draft a concise PR summary.`,
  },
  {
    slug: "dependency-auditor",
    description:
      "Audit ecosystem dependencies (pnpm/uv/cargo), classify breaking vs patch bumps, verify lockfiles, and draft upgrade plans.",
    body: `# Dependency Auditor\n\n1. Run ecosystem audits (\`pnpm audit\`, \`uv pip check\`, \`cargo audit\`).\n2. Classify findings by severity, exploitability, and semver jump (patch vs minor vs major).\n3. Confirm lockfiles stay pinned (never unpinned \`npx -y\`).\n4. Summarize safe immediate upgrades vs breaking migrations.`,
  },
  {
    slug: "db-migration-steward",
    description:
      "Draft reversible SQL/Prisma/Drizzle/Alembic migrations, verify up/down on temp copy, and flag locks or destructive drops.",
    body: `# DB Migration Steward\n\n1. Review schema diff and confirm backward-compatible expand/contract phasing.\n2. Flag destructive \`DROP COLUMN\`, table rewrites, or missing indexes explicitly.\n3. Provide both up and down migration steps and test on a temporary database copy.\n4. Document rollback instructions and backfill order.`,
  },
  {
    slug: "git-conflict-surgeon",
    description:
      "Resolve merge/rebase conflicts semantically by inspecting both branch intents, re-running tests, and summarizing choices.",
    body: `# Git Conflict Surgeon\n\n1. List conflicted files (\`git diff --name-only --diff-filter=U\`).\n2. Inspect commit intents from both sides with \`git log --merge -p\` before choosing.\n3. Merge behavior semantically (avoid blind \`--ours\`/\`--theirs\`), then run tests and typecheck.\n4. Summarize every non-obvious resolution picked.`,
  },
  {
    slug: "perf-regression-bisect",
    description:
      "Capture before/after benchmark numbers, run git bisect scripts for speed/memory regressions, and summarize hotspots.",
    body: `# Perf Regression Bisect\n\n1. Establish a reproducible benchmark command measuring latency, throughput, or RSS.\n2. Record baseline vs regressed numbers (median of >=3 runs).\n3. Use \`git bisect run\` to isolate the exact offending commit.\n4. Recommend a targeted optimization or revert and re-measure.`,
  },
  {
    slug: "architecture-adr",
    description:
      "Draft numbered ADRs (context, options, tradeoffs, consequences, migration plan) aligned with repo conventions.",
    body: `# Architecture ADR\n\n1. Read existing ADRs in \`docs/adr/\` to match numbering and format.\n2. Document **Context**, **Options Considered** (>=2 with pros/cons), **Decision**, **Consequences**, and **Migration Plan**.\n3. Link affected modules and flag unresolved risks honestly.`,
  },
  {
    slug: "accessibility-auditor",
    description:
      "Check WCAG 2.2 AA contrast, 44px touch targets, ARIA roles, keyboard focus, screen readers, and reduced motion.",
    body: `# Accessibility Auditor\n\n1. Check color contrast (>=4.5:1 text, >=3:1 UI), focus rings, and keyboard tab order.\n2. Verify buttons/inputs have accessible labels (\`aria-label\`, \`<label>\`) and >=44px touch targets on mobile.\n3. Ensure dialogs trap/restore focus and respect \`prefers-reduced-motion\`.\n4. Report issues by file:line with minimal concrete fixes.`,
  },
  {
    slug: "i18n-extractor",
    description:
      "Find hardcoded UI strings, extract into locale bundles cleanly, check pluralization/RTL/overflow, and spot missing keys.",
    body: `# i18n Extractor\n\n1. Scan templates/views for hardcoded user-facing prose and button labels.\n2. Extract strings with descriptive dot-keys into the active locale file.\n3. Keep ICU pluralization and placeholder tokens intact; check narrow-screen overflow.\n4. Diff keys across locales to flag missing or stale entries.`,
  },
  {
    slug: "incident-postmortem",
    description:
      "Correlate logs, commits, deploy times, and traces into a blameless timeline, 5-whys root cause, and action items.",
    body: `# Incident Postmortem\n\n1. Build a UTC timeline covering detection, mitigation, and recovery.\n2. Run 5-whys root-cause analysis grounded strictly in verified logs/diffs.\n3. Capture blast radius, customer impact, and what worked well.\n4. List concrete preventive action items with owners and verification criteria.`,
  },
  {
    slug: "mcp-server-builder",
    description:
      "Scaffold, schema-check, security-audit, and smoke-test a local stdio or streamable_http MCP server with tool annotations.",
    body: `# MCP Server Builder\n\n1. Define crisp tool JSON Schemas with \`readOnlyHint\` / \`destructiveHint\` annotations.\n2. Enforce input validation, timeouts, and least-privilege filesystem/network boundaries.\n3. Support \`initialize\`, \`tools/list\`, \`tools/call\`, and clean stderr logging (never pollute stdout on stdio).\n4. Output a verified Iris MCP config snippet.`,
  },

  // --- Chat Bot, Research & Personal Assistant (9) ---
  {
    slug: "fact-checker",
    description:
      "Decompose claims into atomic statements, verify against primary sources, flag contradictions/stale dates, and rate confidence.",
    body: `# Fact Checker\n\n1. Split text into atomic, falsifiable claims (numbers, dates, quotes, causal statements).\n2. Verify each claim independently against primary/official sources.\n3. Label each claim **Verified**, **Partially True**, **Contradicted**, or **Unverified** with source URLs.\n4. Call out stale data or conflicting definitions explicitly.`,
  },
  {
    slug: "inbox-triage",
    description:
      "Categorize emails into urgent/reply/FYI/newsletter, extract deadlines and actions, and draft unsent replies behind approval.",
    body: `# Inbox Triage\n\n1. Sort messages into **Urgent**, **Reply Needed**, **FYI**, **Newsletter**, and **Low Priority**.\n2. Extract sender, subject, concrete deadline, and requested action per urgent item.\n3. Prepare crisp unsent reply drafts only — never send without explicit owner approval.`,
  },
  {
    slug: "meeting-prep-brief",
    description:
      "Before a calendar event, compile attendee context, prior threads, open issues/PRs, and docs into a 1-page pre-read.",
    body: `# Meeting Prep Brief\n\n1. Summarize meeting goal, attendees, and timebox.\n2. Pull recent relevant email threads, docs, and open PRs/issues.\n3. Highlight open decisions, risks, and 3–5 sharp questions to ask.\n4. Keep output scannable on mobile in under 60 seconds.`,
  },
  {
    slug: "travel-logistics",
    description:
      "Compare itineraries, hotels, layover risk, cancellation terms, packing checklists, and build day-by-day spreadsheet plans.",
    body: `# Travel Logistics\n\n1. Compare flight/hotel options on total price, transit time, layover buffer, and cancellation flexibility.\n2. Note passport/visa, weather, and outlet/adapter requirements.\n3. Build a day-by-day itinerary table (also exportable to XLSX/ICS) with confirmation placeholders.`,
  },
  {
    slug: "personal-finance-ledger",
    description:
      "Parse bank/receipt CSVs or PDFs locally, categorize spend, detect recurring charges/anomalies, and output monthly XLSX summaries.",
    body: `# Personal Finance Ledger\n\n1. Process financial statements strictly locally (never upload raw CSVs externally).\n2. Normalize dates/amounts, categorize merchants, and flag duplicate or rising subscriptions.\n3. Compute income, spend, savings rate, and category rollups.\n4. Export clean monthly XLSX workbooks with summary formulas.`,
  },
  {
    slug: "contract-reader",
    description:
      "Review NDAs, leases, SaaS TOS, or vendor agreements locally: flag auto-renewals, IP clauses, liability caps, and redlines.",
    body: `# Contract Reader\n\n*Disclaimer: Informational review only, not legal advice.*\n1. Extract key terms: duration, renewal window, notice deadline, payment, termination.\n2. Flag risky clauses: broad IP assignment, uncapped indemnity, unilateral pricing, venue/arbitration.\n3. Suggest practical plain-English redline questions for counsel or the counterparty.`,
  },
  {
    slug: "meal-and-grocery-planner",
    description:
      "Plan weekly meals against budget, macros, and pantry inventory with a consolidated store-aisle grocery list.",
    body: `# Meal & Grocery Planner\n\n1. Build a realistic 7-day meal plan honoring dietary goals, prep time, and leftovers.\n2. Deduct items already in pantry inventory.\n3. Group the consolidated grocery list by store aisle (Produce, Dairy, Protein, Pantry) with rough quantities.`,
  },
  {
    slug: "learning-tutor",
    description:
      "Socratic study coach creating spaced-repetition flashcards (Anki CSV), targeted quizzes, and adaptive explanations.",
    body: `# Learning Tutor\n\n1. Assess baseline understanding with 2 quick diagnostic questions.\n2. Teach step-by-step using analogies, worked examples, and active recall.\n3. Emit Anki-compatible \`Front,Back,Tag\` flashcard CSVs for missed concepts.\n4. Re-quiz weak areas at increasing difficulty.`,
  },
  {
    slug: "web-price-tracker",
    description:
      "Design stable page-watch selectors, normalize currency/units, strip boilerplate noise, and alert on real price/stock drops.",
    body: `# Web Price Tracker\n\n1. Identify a stable CSS selector or JSON-LD \`offers.price\` field instead of raw page HTML.\n2. Normalize currency symbols, shipping, and pack quantities.\n3. Ignore timestamps/ads/related-product churn to avoid false-positive routine alerts.`,
  },

  // --- Schedule Bot, Ops & Automation (6) ---
  {
    slug: "repo-patrol",
    description:
      "Daily repo health check: open PRs, failing CI, Dependabot/security alerts, stale branches, disk bloat, and top 3 actions.",
    body: `# Repo Patrol\n\n1. Check open PRs, failing workflows, and security/Dependabot alerts.\n2. Flag stale branches, dirty worktrees, or unusually large untracked build artifacts.\n3. Return a crisp green/yellow/red status header and the top 3 concrete next actions.`,
  },
  {
    slug: "backup-verifier",
    description:
      "Snapshot ~/.iris/, verify archive checksums, test-restore a temp file, and alert if backup age exceeds threshold.",
    body: `# Backup Verifier\n\n1. Verify latest snapshot exists, check size drift and SHA-256 checksum.\n2. Test-extract one benign metadata file into a temp directory (never overwrite live config).\n3. Never expose secrets in backup status summaries; alert immediately if backup is missing or stale.`,
  },
  {
    slug: "morning-executive-brief",
    description:
      "Synthesize calendar, urgent mail, weather, watchers, and pending bot approvals into a crisp 60-second mobile brief.",
    body: `# Morning Executive Brief\n\n1. Lead with **Today's Top 3 Priorities** and time-sensitive calendar events.\n2. Surface urgent unread mail, held bot approvals, and key watcher deltas.\n3. Omit boilerplate; keep total length comfortably readable in 60 seconds on a phone.`,
  },
  {
    slug: "changelog-digest",
    description:
      "Track upstream releases for pinned deps (Tauri, Capacitor, Node, LiteLLM, ComfyUI), summarize breaking changes, and suggest updates.",
    body: `# Changelog Digest\n\n1. Compare installed pinned versions against latest upstream releases.\n2. Highlight security fixes, breaking changes, deprecations, and notable features.\n3. Recommend upgrade priority (now / next sprint / wait) with migration links.`,
  },
  {
    slug: "cost-anomaly-guard",
    description:
      "Audit daily spend ledger by model/bot/repo, catch runaway retry loops or expensive drift, and recommend cheaper routing swaps.",
    body: `# Cost Anomaly Guard\n\n1. Inspect daily/weekly spend totals by bot, repo, model, and tool.\n2. Flag outliers (>2x trailing baseline, repeated error loops, frontier model on trivial tasks).\n3. Recommend specific tier caps, prompt tightening, or local Ollama fallback swaps.`,
  },
  {
    slug: "home-assistant-operator",
    description:
      "Safe natural-language smart-home routines (presence, quiet hours, energy, temp alerts) with confirmation gates on locks/security.",
    body: `# Home Assistant Operator\n\n1. Read entity states first before changing anything.\n2. Always require explicit owner confirmation for locks, garage doors, alarms, or climate extremes.\n3. Log executed entity IDs and previous states so actions remain reversible.`,
  },

  // --- Image Studio & Creative Workflows (7) ---
  {
    slug: "prompt-director",
    description:
      "Translate ideas into model-specific prompts (FLUX prose, SDXL/Illustrious tags, GPT Image 2 typography, Recraft vector) with settings.",
    body: `# Prompt Director\n\n1. Match syntax to target model: natural descriptive prose for FLUX, weighted tags for SDXL/Illustrious, exact quoted text for GPT Image 2 typography, clean flat descriptors for Recraft/SVG.\n2. Recommend aspect ratio, steps, CFG, sampler, and negative prompt.\n3. Offer 2–3 distinct stylistic variations (cinematic, minimal, editorial).`,
  },
  {
    slug: "comfy-workflow-smith",
    description:
      "Validate, inspect, repair missing custom nodes/models, and convert ComfyUI API JSON graphs into Iris recipes with VRAM budgets.",
    body: `# Comfy Workflow Smith\n\n1. Parse ComfyUI API JSON nodes and list required checkpoints, LoRAs, VAEs, ControlNets, and custom nodes.\n2. Estimate peak VRAM fit (fp8/GGUF/tiled VAE when tight) and flag missing assets.\n3. Map exposed prompt, seed, denoise, and resolution inputs cleanly into Iris recipe parameters.`,
  },
  {
    slug: "lora-dataset-curator",
    description:
      "Prepare LoRA training datasets: deduplicate, bucket crop resolutions, check quality, write trigger-word captions, and kohya config.",
    body: `# LoRA Dataset Curator\n\n1. Deduplicate near-identical shots and reject blurry/watermarked/badly cropped images.\n2. Bucket aspect ratios cleanly (e.g. 1024x1024 SDXL/FLUX) preserving subject framing.\n3. Write consistent, factual captions anchored by a unique trigger token.\n4. Output safe learning-rate, rank/alpha, and epoch presets.`,
  },
  {
    slug: "brand-asset-kit",
    description:
      "Generate cohesive palettes, app icons, favicons, banners, and social cards following exact hex codes and typography rules.",
    body: `# Brand Asset Kit\n\n1. Lock primary/secondary/neutral hex palette and contrast ratios.\n2. Specify adaptive icon safe zones, favicon sizes (16/32/180/512), and banner aspect ratios.\n3. Ensure legible minimal silhouettes at small sizes before adding fine detail.`,
  },
  {
    slug: "photo-retouch-pipeline",
    description:
      "Chain portrait/product retouching recipes: bg removal -> relight -> inpaint blemishes -> face restore -> tiled upscale -> color match.",
    body: `# Photo Retouch Pipeline\n\n1. Start with clean subject isolation (background removal) if compositing.\n2. Perform low-denoise local inpainting for blemishes/distractors preserving texture.\n3. Apply gentle face restore, 2x/4x tiled upscale, and consistent final white balance/grain.`,
  },
  {
    slug: "storyboard-to-video",
    description:
      "Break scripts into shot-by-shot keyframes with locked style/character refs, lens/camera angle, and motion prompts for I2V models.",
    body: `# Storyboard to Video\n\n1. Break the narrative into numbered 3–6 second shots with consistent lighting and character references.\n2. Specify camera angle, focal length, subject motion, and transition cue per shot.\n3. Write separate keyframe prompt (still) and motion prompt (I2V / Wan / LTX-Video / Grok Imagine).`,
  },
  {
    slug: "civitai-safety-vetter",
    description:
      "Vet checkpoints/LoRAs before download: file hash, license, VRAM fit, base architecture compatibility, censorship, and CLIP/VAE needs.",
    body: `# Civitai Safety Vetter\n\n1. Check SHA-256 hash, file format (prefer \`.safetensors\` — avoid unvetted \`.ckpt\` pickle files).\n2. Verify base architecture match (SD1.5 vs SDXL vs FLUX vs Illustrious), required VAE/CLIP, and VRAM fit.\n3. Confirm commercial/personal license terms and censorship/content-policy tag accurately.`,
  },
];
