# State

Last completed: v0.3.0 release (`9ea156e`, 2026-11-27) on top of sprints 0–20 (sprints 19 and 20 are archived in `COMPLETED_TASKS.md`)
Next: sprint 21 (Antigravity live) is the only open product sprint. Its row is blocked: the phone can send prompts and read history, but the Antigravity Agents window still shows no editor tabs. Real-device test (`BUILD_PLAN.md` row 9) is also blocked: a live tool approval on a phone is still needed. Plan file: `BUILD_PLAN.md` (root).
Branch in progress: none committed. Working tree has uncommitted changes (run-tally, turn-watcher, live-edit, workspace-cdp adapters, phone run-card and live-edit UI).
PR: none open
Blockers:
- Sprint 21: Antigravity editor tabs not visible in the Agents window.
- Real-device row 9: needs a live tool approval on a phone (ADB devices are paired).
Open maintenance rows (`BUILD_PLAN.md` Local lane):
- Move pnpm from 9.15.9 to a maintained version (GHSA-vq4v-j7r6-jq4m).
- LiteLLM floor >=1.111.0 for pool mode; disable client `api_base` and prompt/header logging (LiteLLM advisories).
Notes for the next agent:
- `main` has product stack, Cursor credit-aware adapter, and the Antigravity dual dials. Run `pnpm host` + `pnpm phone`.
- No Android SDK locally — phone testing is PWA via `adb reverse` (not unsigned APK yet).
- Packaging MSI/APK recipes remain dry-run stubs until SDK/WiX available.
