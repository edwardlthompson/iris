# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 9 · LOCAL 9 · CLOUD 0 · AUTO 1 · HUMAN 0 · ADB 1 · **11 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md)

This file is the live board. The product work order (sprints 0–21) is [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md). Finished work: [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

**Who:** `AGENT` code · `HUMAN` person · `ADB` device · `AUTO` CI/scripts
**Venue (AGENT only):** `[LOCAL]` This Computer · `[CLOUD]` Cursor Cloud
**State:** 🔲 open · ✅ done · ❌ blocked — reason

Format: `🔲 [AGENT][LOCAL] Short task — scope: path/prefix`. Sequential `[AGENT]` first.

## Smoke gate (hard stop)

After every `[AGENT]` row: `pnpm typecheck`, `pnpm lint`, and `pnpm test` must pass (Iris stack). Template gates: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto` when touching template paths.

### Product (do not drift)

> Auto-managed from `AGENT.md`. Do not hand-edit inside markers. Read `AGENT.md` before any sprint row.

<!-- product-brief-sync:begin -->
Self-hosted phone remote for coding agents with cost-aware routing (direct or pool).
Keywords: iris, remote, pwa, routing, acp, e2ee, litellm, pool, proteus, chrysaor
<!-- product-brief-sync:end -->

> Full product index is in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md) (§A3). Finished rows live in COMPLETED_TASKS.md.

> Sprints 21–40 are completed and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

> **Feedback fixes & feature plan (2026-12-03)** archived in COMPLETED_TASKS.md @ `8c378d9`.

### Open PRs (synced)

> Auto-managed. Do not hand-edit rows inside the markers.

<!-- open-prs-sync:begin -->
- 🔲 [AUTO] Merge Dependabot [#36](https://github.com/edwardlthompson/iris/pull/36) (chore(deps): bump minimatch from 11.0.9 to 11.0.10 in /examples/web)
- 🔲 [AGENT][LOCAL] Merge release [#35](https://github.com/edwardlthompson/iris/pull/35) (chore(main): release 0.7.0) — scope: .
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

Standing queue for This Computer. Rows: `🔲 [AGENT][LOCAL] … — scope: path`. Finished rows move to [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (2026-12-04 cleanup).

<!-- local-agent-lane:begin -->
- ❌ [AGENT][LOCAL] P2 Install free image models and test each — scope: `packages/host/src/image-models.ts`, `packages/host/src/image-install.ts`, `packages/host/src/image-model-install.ts`, `apps/phone/www/images-tab.js`. Paused 2026-12-04 at the test-image step. Done: ComfyUI 0.47.0 is installed on D:; SD 1.5 (`v1-5-pruned-emaonly.safetensors`, 4,265,146,304 bytes, SHA-256 checked) and SDXL-Turbo (`sd_xl_turbo_1.0_fp16.safetensors`, 6,938,081,905 bytes) are in `D:/ComfyUI/models/checkpoints`. The catalogue, download, free-space check, adapter and Models sheet are built with unit tests. Blocked: no test image yet, because ComfyUI runs out of memory on this Windows PC (about 60 of 65 GB commit in use; the 1.5 GB page file on C: is full). Done when both test images pass and are checked by eye, I83-9 is recorded in `docs/DECISIONS.md`, this row is ✅ and moved to `COMPLETED_TASKS.md`, and the gate passes (`pnpm typecheck`, `pnpm lint`, `pnpm test`). The seven files that failed lint before this work were formatted on 2026-12-04 (see `COMPLETED_TASKS.md`), so lint passes.
- 🔲 [AGENT][LOCAL] P2 Make the SD 1.5 test image in ComfyUI — start ComfyUI with `--listen 127.0.0.1 --port 8188 --disable-auto-launch --disable-pinned-memory`, with TEMP and TMP set to a folder on D:. Then, from `packages/host`, run `IRIS_LIVE_COMFY=1 IRIS_LIVE_OUT=<folder> pnpm exec vitest run src/image-comfy-live.test.ts -t "Stable Diffusion 1.5"` and check the PNG by eye. It needs free memory: close the large apps first, or do it on Linux, where ComfyUI is installed by hand (see I83-4) and the two checkpoint files can be copied into its `models/checkpoints` folder. — scope: `packages/host/src/image-comfy-live.test.ts`
- 🔲 [AGENT][LOCAL] P2 Make the SDXL-Turbo test image in ComfyUI — the same run with `-t "SDXL-Turbo"` (the test is labelled SDXL-Turbo (fp16)), then check the PNG by eye. Same memory need as the SD 1.5 row. — scope: `packages/host/src/image-comfy-live.test.ts`
- 🔲 [AGENT][LOCAL] P2 Name the reason when ComfyUI fails — the adapter reports "comfyui returned no image" and drops the `execution_error` message and node that ComfyUI sends, so the error gives no reason. Put ComfyUI's message in the error, with a test. — scope: `packages/pool/src/image/comfyui.ts`, `packages/pool/src/image/comfyui.test.ts`
- 🔲 [ADB] P2 Check the Models sheet on the paired phone — so far it has only been checked in the built-in browser at 375 px. Check that no live run is going, rebuild and restart the Iris host (the sheet is not served until then), then in the Images tab tap Image models on device 8bf09993 (`adb -s 8bf09993`). Both models should be listed, with the folder shown. Ask before changing any system setting. — scope: `apps/phone/www/images-models-model.js`, `apps/phone/www/images-tab.js`
- 🔲 [AGENT][LOCAL] Add a hybrid ML-KEM-768 step to the phone-to-host session key (mix an ML-KEM shared secret into the SPAKE2+ key, keep SPAKE2+ for code auth) and list every 256-bit curve Iris uses (host X25519 keys, SPAKE2+ ed25519 suite) — scope: packages/host/src/ (news P2, 2026-12-04) https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/
- 🔲 [AGENT][LOCAL] Move the Antigravity quota poll off agy -p to agy usage --json (keep -p as fallback) and warn in leg setup when agy is older than 1.5.24 — scope: packages/usage/src/antigravity.ts (news P2, 2026-12-04) https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.24
- 🔲 [AGENT][LOCAL] Raise the LiteLLM pool floor from 1.111.0 to 1.112.2 (accept 1.108.25 LTS) in the generated config, MSI/deb metadata, start-litellm.ps1 and THREAT_MODEL — scope: packages/pool/,packaging/,docs/THREAT_MODEL.md (news P2, 2026-12-05) https://github.com/BerriAI/litellm/security/advisories/GHSA-mr5r-2ffj-28wp
- 🔲 [AGENT][LOCAL] Raise MCP optional_min_pins and the MCP_RECIPES table to mcp-server-git/mcp-server-fetch 2026.12.5, server-filesystem 2.4.2, server-everything 2.4.1 (server-memory 2.2.3 if listed) and the Inspector floor to >=2.18.0 / >=1.0.8 — scope: .cursor/mcp-allowlist.json,docs/MCP_RECIPES.md,scripts/lib/mcp_allowlist.py,tests/test_mcp_recipes.py (news P2, 2026-12-05) https://github.com/modelcontextprotocol/servers/releases/tag/v2.7.0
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
| Feedback fixes & feature plan         | 2026-12-03 | yes                |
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
