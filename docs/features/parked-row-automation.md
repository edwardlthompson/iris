# Feature: Parked-row automation (2027-01-01)

> Parked board rows wait on a prerequisite: a device, a download, a merge, a repository setting, or an owner decision. This feature adds the checks and scripts that do the automatable part, and records the choices (decisions PK-1 to PK-8 in [docs/DECISIONS.md](../DECISIONS.md)).

## Acceptance criteria

- ✅ `scripts/parked-rows.mjs` prints each parked row as ready, blocked, owner or paused, with the next step. It only reads (`scripts/parked-rows.test.mjs`)
- ✅ `scripts/android-smoke.mjs` picks a device by model or API level, never prints a serial, and installs or launches only with `--apk` or `--launch` (`scripts/android-smoke.test.mjs`)
- ✅ `scripts/llamacpp-bench.mjs` runs llama-bench on two builds, decode and prompt only, and writes a summary (`scripts/llamacpp-bench.test.mjs`)
- ✅ `scripts/lib/gguf-header.mjs` reads a GGUF header without loading the model (`scripts/lib/gguf-header.test.mjs`)
- ✅ A CI alert honours the global snooze and mute (`packages/host/src/alert-gate.test.ts`), and the PWA shows the Android CI line (`apps/phone/src/ci-alert.test.ts`)
- 🔲 The CI line on the test phone (device check, owner's yes; see [waiting-and-ci-alerts](waiting-and-ci-alerts.md))
- 🔲 The llama.cpp benchmark run (owner's yes for the two downloads)
- 🔲 The STR-02 speaker models, the Blender install and the S93-06 repository are owner decisions

## Smoke scenario

1. _Given_ this repository, with the test phone attached over adb
2. _When_ `node scripts/parked-rows.mjs` runs
3. _Then_ every parked row prints its state and next step, and no device serial appears in the output
4. _And_ `node scripts/android-smoke.mjs --model CPH2655` prints PASS or FAIL for the installed app, and installs nothing

## Container map

| Layer | Path |
|-------|------|
| Parked-row status | `scripts/parked-rows.mjs` |
| Device smoke | `scripts/android-smoke.mjs` |
| Device helpers (by model or API, never serials) | `scripts/lib/adb.mjs` |
| GGUF header reader | `scripts/lib/gguf-header.mjs` |
| llama.cpp benchmark | `scripts/llamacpp-bench.mjs` |
| CI alert gate | `packages/host/src/alert-gate.ts` |
| PWA CI line | `apps/phone/www/ci-alert.js` |

## Tests

- Automated: yes — `scripts/parked-rows.test.mjs`, `scripts/android-smoke.test.mjs`, `scripts/llamacpp-bench.test.mjs`, `scripts/lib/gguf-header.test.mjs`, `packages/host/src/alert-gate.test.ts`, `apps/phone/src/ci-alert.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `node scripts/parked-rows.mjs` (read-only; the device and download steps are owner actions)

## Critique

| Issue | Resolution |
|-------|------------|
| A status check could act on a device or a download | It only reads. Install and launch stay behind explicit flags in `android-smoke.mjs` |
| A device serial could reach the output | The device helpers return model, API and release only; the row output is tested for serials |
| A damaged alert gate file could be overwritten | `readStateFile` sets it aside (rule R-02); the test checks the damaged bytes are kept |
| Speculative decoding could not be measured | Decode and prompt only, recorded as PK-3 |
