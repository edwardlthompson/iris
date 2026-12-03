# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 1 · LOCAL 1 · CLOUD 0 · AUTO 4 · HUMAN 0 · ADB 0 · **5 open**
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
- 🔲 [AUTO] Merge Dependabot [#33](https://github.com/edwardlthompson/iris/pull/33) (chore(deps): bump the github-actions group with 3 updates)
- 🔲 [AUTO] Merge Dependabot [#32](https://github.com/edwardlthompson/iris/pull/32) (chore(deps): bump gradle-wrapper from 9.9.2 to 9.9.3 in /examples/android in the android-dependencies group)
- 🔲 [AUTO] Merge Dependabot [#31](https://github.com/edwardlthompson/iris/pull/31) (chore(deps): bump the node-dependencies group in /examples/node with 5 updates)
- 🔲 [AUTO] Merge Dependabot [#30](https://github.com/edwardlthompson/iris/pull/30) (chore(deps-dev): bump the web-dependencies group in /examples/web with 5 updates)
- 🔲 [AGENT][LOCAL] Merge release [#29](https://github.com/edwardlthompson/iris/pull/29) (chore(main): release 0.6.0) — scope: .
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
_No local agent items._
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
