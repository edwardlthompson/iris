# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 7 · LOCAL 7 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 0 · **7 open**
<!-- /remaining-tally -->


**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md)

This file is the live board. The product work order (sprints 0–21) is [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md). Finished work: [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

**Who:** `AGENT` code · `HUMAN` person · `ADB` device · `AUTO` CI/scripts  
**Venue (AGENT only):** `[LOCAL]` This Computer · `[CLOUD]` Cursor Cloud  
**State:** 🔲 open · ✅ done · ❌ blocked — reason

Format: `🔲 [AGENT][LOCAL] Short task — scope: path/prefix`. Sequential `[AGENT]` first.

## Smoke gate (hard stop)

After every `[AGENT]` row: `pnpm lint` and `pnpm test` must pass (Iris stack). Template gates: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto` when touching template paths.

### Product (do not drift)

> Auto-managed from `AGENT.md`. Do not hand-edit inside markers. Read `AGENT.md` before any sprint row.


<!-- product-brief-sync:begin -->
Self-hosted phone remote for coding agents with cost-aware routing (direct or pool).  
Keywords: iris, remote, pwa, routing, acp, e2ee, litellm, pool, proteus, chrysaor
<!-- product-brief-sync:end -->


> Full product index is in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md) (§A3). Finished rows live in COMPLETED_TASKS.md.

> Sprints 21–40 are completed and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

### Open PRs (synced)

> Auto-managed. Do not hand-edit rows inside the markers.


<!-- open-prs-sync:begin -->
_No open Dependabot or Release Please PRs._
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
- 🔲 [AGENT][LOCAL] Keep the Antigravity CLI leg within the Nov 30 Antigravity terms §6 (the ACP leg and the headless agy -p "/usage" poll are now explicitly permitted): never read or reuse agy OAuth tokens, never expose Antigravity as a raw model in the LiteLLM pool, never share one sign-in across paired users, and replace the account-ban warning in CLI_SETUP.md with those limits — scope: packages/usage/src/antigravity.ts,packages/host/src/,packages/pool/,docs/help/CLI_SETUP.md (news P2, 2026-12-01; replaces the 2026-11-30 P1 lockout row) https://antigravity.google/terms/
- 🔲 [AGENT][LOCAL] Re-verify the Cursor adapter against Grok Build (Cursor renamed Nov 30): test CDP Agents-window/workbench detection and selectors against the rewritten Agents Window open beta, check whether the install path or exe name changed from Programs/cursor/Cursor.exe, and confirm the api2.cursor.sh token refresh and the agent CLI leg still work — scope: packages/adapter-cursor/src/,packages/usage/src/session-db.ts,packages/host/src/ (news P1, 2026-12-01) https://forum.cursor.com/t/cursor-is-now-grok-build/179623
- 🔲 [AGENT][LOCAL] Stop passing phone prompts through cmd.exe on Windows: spawn claude.cmd without shell: true (cross-spawn >=7.1.0 or the prompt on stdin) and pin cross-spawn >=7.1.0 with a pnpm override — scope: packages/adapter-claude/src/cli-runtime.ts,packages/host/src/leg-setup.ts,package.json,pnpm-lock.yaml (news P2, 2026-12-01) https://github.com/advisories/GHSA-ghv9-86vm-4v8m
- 🔲 [AGENT][LOCAL] Switch the Antigravity quota poll from agy -p /usage --output-format json to the new agy usage --json subcommand (Antigravity CLI 1.5.22+), check its JSON against parseAgyUsage, and keep the -p /usage call and the started-a-model-turn guard as the fallback for older CLIs — scope: packages/usage/src/antigravity.ts,packages/usage/src/ (news P2, 2026-12-02) https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.22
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

**Archived Sprints**

| Sprint                                | Complete   | COMPLETED_TASKS.md |
| ------------------------------------- | ---------- | ------------------ |
| 21 — Antigravity live                 | 2026-12-01 | yes                |
| 22 — Live view and composer           | 2026-11-30 | yes                |
| 23 — Settings, desktop and screen     | 2026-11-30 | yes                |
| 24 — Android device feel              | 2026-11-30 | yes                |
| 25 — Secure the control plane         | 2026-11-30 | yes                |
| 26 — Off-LAN remote access            | 2026-12-01 | yes                |
| 27 — Prompt shaping and usage         | 2026-12-01 | yes                |
| 28 — Commands, release and ladder     | 2026-12-01 | yes                |
| 29 — README                           | 2026-12-01 | yes                |
| 30 — Fix now: privacy, bugs and build | 2026-12-01 | yes                |
| 35 — Composer buttons and dial spacing| 2026-12-01 | yes                |
| 36 — Settings and usage sheets        | 2026-12-01 | yes                |
| 37 — Model ladder: axes, colour and access | 2026-12-01 | yes           |
| 38 — Slash preview and command glossary | 2026-12-01 | yes               |
| 39 — README refresh                   | 2026-12-01 | yes                |
| 40 — Device checks for Sprints 34–39  | 2026-12-01 | yes                |

Product work order: [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).
