# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 5 · LOCAL 5 · CLOUD 0 · AUTO 2 · HUMAN 0 · ADB 1 · **8 open**
<!-- /remaining-tally -->


**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md)

This file is the live board. The product work order (sprints 0–21) is [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md). Finished work: [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

**Who:** `AGENT` code · `HUMAN` person · `ADB` device · `AUTO` CI/scripts  
**Venue (AGENT only):** `[LOCAL]` This Computer · `[CLOUD]` Cursor Cloud  
**State:** 🔲 open · ✅ done · ❌ blocked — reason

Format: `🔲 [AGENT][LOCAL] Short task — scope: path/prefix`. Sequential `[AGENT]` first.

## Smoke gate (hard stop)

After every `[AGENT]` row: `pnpm lint` and `pnpm test` must pass (Iris stack). Template gates: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto` when touching template paths.

## Backlog — Iris agent on Venice

Not the next sprint. These rows are what would make Iris edit like Cursor while the model is a Venice model. Do not start them unless a sprint says so.

- 🔲 Plan, edit several files, run the allowlisted tests, read the failure, and patch again until the task is done — scope: packages/host
- 🔲 Show the diff and let the phone accept or undo it — scope: apps/phone
- 🔲 Index the locked repo so a prompt can find the right file without reading the whole tree — scope: packages/host
- 🔲 Terminal output from the allowlisted commands comes back into the same turn — scope: packages/host
- 🔲 Language diagnostics for the locked repo, without an extension host — scope: packages/host
- 🔲 Rebuild the phone shell after a UI edit so desktop, PWA, and Android match the file — scope: apps/phone

---

### Product (do not drift)

> Auto-managed from `AGENT.md`. Do not hand-edit inside markers. Read `AGENT.md` before any sprint row.


<!-- product-brief-sync:begin -->
Self-hosted phone remote for coding agents with cost-aware routing (direct or pool).  
Keywords: iris, remote, pwa, routing, acp, e2ee, litellm, pool, proteus, chrysaor
<!-- product-brief-sync:end -->


> Full product index is in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md) (§A3). Finished rows live in COMPLETED_TASKS.md.

### Real-device testing (open)

9. ❌ [ADB] Install APK (or PWA shortcut) on phone + tablet; pair; send one real prompt; approve one tool — scope: devices/ — blocked: b5214fc6, 8bf09993, and R52T10C5SEP are paired and b5214fc6 sent a prompt; a live tool approval is still required

### Sprint 21 — Antigravity live

<!-- parallel_exception: single blocked row, nothing to parallelize -->
1. ❌ [AGENT][LOCAL] Drive the running Antigravity IDE from the phone (prompts, history, editor tabs) — scope: packages/adapter-antigravity, apps/phone — blocked: the leg is connected on CDP :9000 and prompts plus sidebar history work; the Agents window still has no editor tabs

### Open PRs (synced)

> Auto-managed. Do not hand-edit rows inside the markers.


<!-- open-prs-sync:begin -->
- 🔲 [AUTO] Merge Dependabot [#27](https://github.com/edwardlthompson/iris/pull/27) (chore(deps): bump zod from 3.25.76 to 4.6.6 in the npm_and_yarn group across 1 directory)
- 🔲 [AUTO] Merge Dependabot [#26](https://github.com/edwardlthompson/iris/pull/26) (chore(deps): bump the npm_and_yarn group across 16 directories with 1 update)
<!-- open-prs-sync:end -->


### Template gaps (synced)

> Auto-managed. Do not hand-edit inside markers.


<!-- template-gaps-sync:begin -->
_No template gaps; .template-version matches upstream (or template maintainer N/A)._
<!-- template-gaps-sync:end -->


### UX & UI inventory


<!-- ux-inventory:begin -->
_No UX inventory items._
<!-- ux-inventory:end -->


### Local agent (This Computer)

Standing queue for This Computer. Rows: `🔲 [AGENT][LOCAL] … — scope: path`.


<!-- local-agent-lane:begin -->
- 🔲 [AGENT][LOCAL] Move iris from pnpm 9.15.9 to a maintained pnpm (12.25.1+, or 11.29.x which is past GHSA-vhr2-359g-qgjm; not 11.5.3–11.28.4) in packageManager and ci.yml, with an explicit allowlist of deps that need build scripts — scope: package.json,.github/workflows/ci.yml,pnpm-lock.yaml,pnpm-workspace.yaml (news P2, 2026-11-27) https://github.com/pnpm/pnpm/security/advisories/GHSA-vq4v-j7r6-jq4m
- 🔲 [AGENT][LOCAL] Set a LiteLLM floor of >=1.111.0 for pool mode (generated config, MSI/deb optional component, docs) and turn off client-supplied api_base and prompt/header logging in the generated config — scope: packages/pool/,packaging/,docs/ (news P2, 2026-11-27) https://github.com/BerriAI/litellm/security/advisories
- 🔲 [AGENT][LOCAL] Default OpenRouter pool requests to provider data_collection "deny" and zdr true via the generated LiteLLM config, with a per-pool opt-out and a ZDR / may-retain label in the pool picker and cost estimate — scope: packages/pool/src/litellm.ts,packages/pool/src/chrysaor.ts,packages/protocol/,docs/THREAT_MODEL.md (news P2, 2026-11-28) https://openrouter.ai/blog/announcements/data-processing-incidents-on-inference-providers/
- 🔲 [AGENT][LOCAL] Stop driving agy on consumer Google sign-in: remove the background agy -p "/usage" poll and keep the Antigravity CLI leg off and never router-picked unless GEMINI_API_KEY or Google Cloud auth is set; fix the personal-account advice in CLI_SETUP.md — scope: packages/usage/src/antigravity.ts,packages/host/src/,packages/adapter-acp/,docs/help/CLI_SETUP.md (news P1, 2026-11-30) https://github.com/google-antigravity/antigravity-cli/issues/1493
<!-- local-agent-lane:end -->


### Cloud agent (Cursor Cloud)

Standing queue for Cursor Cloud. Rows: `🔲 [AGENT][CLOUD] … — scope: path`.


<!-- cloud-agent-lane:begin -->
_No cloud agent items._
<!-- cloud-agent-lane:end -->


---

## Ongoing Maintenance

Not a checklist. Monday cron and Dependabot own hygiene. Product sprints are in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).

## Archive

Sprints 0–20 and Phone UI absorb: see [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (@ `d1c692b`).

Product work order: [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).
