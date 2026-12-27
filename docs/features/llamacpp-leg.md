# Feature: llama.cpp local leg (`llamacpp`)

> Tracks brief rows `S91-01`–`S91-11` (recorded on `BUILD_PLAN.md` as `S92-01`–`S92-11` because `S91` was already used for the routing UI block; see `docs/DECISIONS.md` `LL-1`). Branch: `sprint/91-llamacpp`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Acceptance criteria

- ✅ `llamacpp` is registered in `LadderModel["leg"]`, `legPriority` (ranked after paid legs and pool), and `LEG_NAMES.llamacpp = "llama.cpp (local)"`, with capability profile (`headless: true`, `streaming: true`, `toolApproval: true`, `imageInput: false`, `planMode: false`, `modelSelect: false`, `resume: false`, `costReporting: true` at `$0`, `baseUrlOverride: false`).
- ✅ Supervisor locates `llama-server` (pref → `PATH` → `%LOCALAPPDATA%\llama.cpp\llama-server.exe` → `/usr/local/bin/llama-server`), spawns detached with log under `~/.iris/logs/`, polls `/health` + model name up to 90s (failing with last 40 log lines), reuses one instance per port, and kills the tree on stop.
- ✅ Canonical launch flags (`-m`, `-c`, `-fa`, `--jinja`, `-ngl 99`, `--cache-type-k q8_0`, `--cache-type-v q8_0`, `--parallel 1`, `--host 127.0.0.1`, `--port`), context default `32768` clamped `[8192, 65536]`, port default `8080`.
- ✅ VRAM guard reuses `image-hardware.ts` probe; refuses spawn below `20 GB` free with `ComfyUI is holding VRAM (<x> GB free, 20 needed)` and `stop_comfyui` action.
- ✅ Pinned catalog entry for `muse-glimmer-1.5-30b` (`Q4_K_M`, Apache 2.0, `bartowski/Muse-Glimmer-1.5-30B-GGUF` sha256 verified, fallback `AtomicChat`).
- ✅ Resumable download with SHA-256 verification, delete-on-mismatch, move into `~/.iris/models/llamacpp/`, single-model selection.
- ✅ UI health states (`ready`, `loading`, `stopped`, `no_binary`, `low_vram`, `model_missing`, `failed`) with reason + action; failed legs dimmed, never hidden.
- ✅ Frontier view shows `"ready now"` while ready and `"not routed"` when not; routing source id `leg:llamacpp` wired.
- 🔲 Migration on this PC (`S92-10` / brief `S91-10`): binary version logged, Glimmer downloaded + verified, `/health` 200, two smoke prompts with timings recorded below.
- 🔲 Qwen removal (`S92-07` / brief `S91-07`): only runs **after** `S92-10` passes; `ladder-snapshot.json` and `venice-models.json` untouched.

## Smoke scenario

1. _Given_ `llama-server` is installed and ≥20 GB VRAM is free (ComfyUI stopped)
2. _When_ the owner selects Muse Glimmer 1.5 30B and starts the `llamacpp` leg
3. _Then_ `/health` returns 200 with model confirmation, a smoke prompt returns a code answer at `$0`, and a second prompt reuses the loaded model without reloading.

## Container map

| Layer | Path |
|-------|------|
| Leg & caps | `packages/host/src/llamacpp-leg.ts` |
| Supervisor | `packages/host/src/llamacpp-server.ts` |
| Flags | `packages/host/src/llamacpp-flags.ts` |
| VRAM guard | `packages/host/src/llamacpp-vram-guard.ts` |
| Catalog | `packages/host/src/llamacpp-catalog.ts` |
| Installer | `packages/host/src/llamacpp-install.ts` |
| UI health | `apps/phone/www/llamacpp-health-model.js` |
| Labels / order | `apps/phone/www/ladder-plan-model.js`, `packages/host/src/route-source.ts`, `apps/phone/www/routing-source-order-model.js` |
| Tests | `packages/host/src/llamacpp-*.test.ts`, `apps/phone/src/llamacpp-leg-ui.test.ts` |

## Tests

- Automated: yes — `packages/host/src/llamacpp-leg.test.ts` (expanded in each row) + `apps/phone/src/llamacpp-leg-ui.test.ts`.
- Coverage: leg registration, supervisor lifecycle, flag clamping, VRAM guard contention/recovery, catalog checksum validation, resumable download + mismatch delete, health UI states, frontier view labels.

## Fallback validation

- Why tests are not feasible: N/A for unit tests; live PC migration (`S92-10`) requires `llama-server.exe` on this PC.
- Command: `pnpm --filter @iris/host test -- src/llamacpp-leg.test.ts`

## Open items

- ✅ `S92-02` supervisor
- ✅ `S92-03` flags
- ✅ `S92-04` VRAM guard
- ✅ `S92-05` catalog entry
- ✅ `S92-06` download & install
- ✅ `S92-08` UI health states
- ✅ `S92-09` labels & frontier view
- 🔲 `S92-10` PC migration + smoke prompt (requires `llama-server.exe` on this PC)
- 🔲 `S92-07` remove Qwen (blocked on `S92-10` passing)
- ✅ `S92-11` docs, README, CHANGELOG, version
- 🔲 `S92-A1`–`S92-A3` ADB device checks
- 🔲 `S92-H1` confirm quant and whether to keep Ollama leg (default: Q4_K_M, keep Ollama leg)

## Migration measurements (S92-10)

_STOPPED (Section 9 stop condition #1, 2026-12-27): `llama-server.exe` is not installed on this PC (only DaVinci Resolve's `llama.dll` exists; `PATH` and `%LOCALAPPDATA%\llama.cpp\` have no `llama-server`). Live GPU readout: `NVIDIA GeForce RTX 4090, 24564 MiB total, 19745 MiB free (19.28 GB), 4398 MiB used`. Existing Ollama model `hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS` (16 GB) was left **untouched** per Section 1. Install `llama-server.exe` (e.g. `winget install ggml.llamacpp` or place the release binary in `%LOCALAPPDATA%\llama.cpp\`), ensure ≥20 GB free VRAM, then resume `S92-10` → `S92-07`._

## Notes

- One RTX 4090 (24 GB VRAM) shared with ComfyUI. About 17.3 GB weights + 32k `q8_0` KV cache leaves tight headroom; never run both simultaneously.
- No AA score means no Pareto rung; `llamacpp` serves exactly one loaded model at a time.
- `--jinja` is mandatory so tool calls use the model's own chat template.
- Never delete Qwen before `S92-10` passes.
