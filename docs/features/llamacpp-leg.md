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
- ✅ Migration on this PC (`S92-10` / brief `S91-10`): binary version logged, Glimmer downloaded + verified, `/health` 200, two smoke prompts with timings recorded below.
- ✅ Qwen uninstall (`S92-07` / brief `S91-07`, updated per `LL-2`): ran **after** `S92-10` passed; `hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS` deleted from Ollama (`15.2 GB` freed); `local-llm-catalog.ts`, `ladder-snapshot.json`, and `venice-models.json` untouched.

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
- Command: `bash scripts/verify.sh` (targeted: `pnpm --filter @iris/host test -- src/llamacpp-leg.test.ts`)

## Open items

- ✅ `S92-02` supervisor
- ✅ `S92-03` flags
- ✅ `S92-04` VRAM guard
- ✅ `S92-05` catalog entry
- ✅ `S92-06` download & install
- ✅ `S92-08` UI health states
- ✅ `S92-09` labels & frontier view
- ✅ `S92-10` PC migration + smoke prompt
- ✅ `S92-07` uninstall Qwen from Ollama (catalog kept per `LL-2`)
- ✅ `S92-11` docs, README, CHANGELOG, version
- 🔲 `S92-A1`–`S92-A3` ADB device checks
- 🔲 `S92-H1` confirm quant and whether to keep Ollama leg (default: Q4_K_M, keep Ollama leg)

## Migration measurements (S92-10)

Verified 2026-12-27 on Windows x86_64 (`NVIDIA GeForce RTX 4090`, 24,564 MiB total):

- **Binary:** `C:\Users\edwar\AppData\Local\Microsoft\WinGet\Packages\ggml.llamacpp_Microsoft.Winget.Source_8wekyb3d8bbwe\llama-server.exe`
- **Version:** `1.2.0-dev (build 13728, commit 3aac6b710)`, Clang 22.1.8, backend `Vulkan0: NVIDIA GeForce RTX 4090`
- **Flag fix discovered live:** build `13728` requires `-fa on` (bare `-fa` consumed `--jinja` and exited `1`); fixed in `packages/host/src/llamacpp-flags.ts`.
- **Model path:** `C:\Users\edwar\.iris\models\llamacpp\Muse-Glimmer-1.5-30B-Q4_K_M.gguf` (`17,306,348,160` bytes, downloaded in `220.2s` from pinned `bartowski/Muse-Glimmer-1.5-30B-GGUF` commit `3c3ccdaf7ac7a143554f67852ad2979e7ceb3733`)
- **Verified SHA-256:** `70c3bdbb72b581b457ec7b53199b9a6411f857f9212faa4c6ae908d302cf3b32` (exact match)
- **Selection file:** `C:\Users\edwar\.iris\llamacpp-selected.json`
- **Log file:** `C:\Users\edwar\.iris\logs\llamacpp-8080.log`
- **Load time (`/health` 200):** cold first load `82,501 ms`, warm shader-cache load `63,946 ms`
- **VRAM while loaded:** `20,028 MiB` used / `4,115 MiB` free / `24,564 MiB` total
- **Smoke 1 (`isPalindrome` TypeScript code prompt, `max_tokens: 1200`):** TTFT `407 ms` · `42.55 tok/s` · prompt `582.70 tok/s` · `thinkChars: 4459` · returned valid `export function isPalindrome(s: string): boolean` code. (Earlier capped `max_tokens: 240` cold-prefill run: TTFT `16,088 ms` · `38.76 tok/s`, spent in `reasoning_content`.)
- **Smoke 2 (stays loaded, follow-up Vitest test prompt):** TTFT `216 ms` · `41.00 tok/s` · prompt `256.66 tok/s` · `thinkChars: 5159` (confirmed model stayed loaded; verbose reasoning model needs >1200 `max_tokens` or reasoning cap to finish both thought and content).
- **Stop:** exited cleanly in `2,028 ms`, port `:8080` released.
- **Qwen uninstall (`S92-07` / `LL-2`):** ran after `S92-10` passed; `ollama rm hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS` deleted the `16 GB` model (`C:` free `121.30 GB` → `136.50 GB`, `+15.20 GB`). `local-llm-catalog.ts` Qwen entries intentionally kept per owner decision `LL-2`.

## Notes

- One RTX 4090 (24 GB VRAM) shared with ComfyUI. About 17.3 GB weights + 32k `q8_0` KV cache leaves tight headroom; never run both simultaneously.
- No AA score means no Pareto rung; `llamacpp` serves exactly one loaded model at a time.
- `--jinja` is mandatory so tool calls use the model's own chat template.
- Never delete Qwen before `S92-10` passes.
