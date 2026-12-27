Row: Cross-bot feed + Legs llamacpp + HUMAN/ADB pass (done)
Branch: sprint/92-adapt
Feature doc: docs/features/adaptations.md
Last green commit: 7e01e89
Done in this row: Added packages/host/src/feed/feed-context.ts and wired read-only fenced cross-bot feed awareness into coding bots (pool-context.ts + control.ts CLI), chat/schedule/PM bots (pool-runtime.ts + bot-run.ts CLI) with strict repo-isolation rules. Added llamacpp leg card in legs.ts and uninstallSelectedLlamacppModel in llamacpp-install.ts/control.ts. Rebuilt @iris/host and restarted via WD-1 (PID 40584); verified live llama.cpp (local) Active and Muse Glimmer 1.5 Installed/Uninstall. Recorded OD-1/OD-2/OD-3 owner decisions (S90-H1/S92-H1 done; BL-1/BL-2 paused). Ran ADB/live checks: S90-A1, S92-A1, S92-A2, S92-A3 passed; S90-A2 failed on Android WebView touch drag (HTML5 draggable does not fire on touch).
Next exact step: Fix S90-A2 touch drag with pointer events in tools-ui.js, sync Android assets (v380), and merge/rebuild desktop & Android once owner approves.
Blockers: S93-06 stopped (ArmorerLabs/Armorer-Gauntlet HTTP 404); S90-A2 needs pointer-event touch drag handler + APK rebuild.
