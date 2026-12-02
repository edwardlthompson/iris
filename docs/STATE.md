# State

Last completed: v0.3.0 release (`9ea156e`, 2026-11-27) on top of sprints 0–20 (sprints 19 and 20 are archived in `COMPLETED_TASKS.md`)
Current work (29 November 2026, not committed): command-line legs for Cursor, Antigravity and Grok Build over ACP. They come with the approval ladder, per-turn usage, plan-limit parking, Stop, and cleanup of leftover runs. A prompt on these legs needs no editor window. Details: `docs/features/cli-legs.md`. Decisions C-13 to C-22: `docs/DECISIONS.md`.
Next: review and commit the CLI-leg work. Then re-scope sprint 21 (Antigravity live) in `BUILD_PLAN.md` to the CLI leg, since the window path it describes no longer serves prompts.
Branch in progress: none committed. Uncommitted: the CLI legs, the phone Approvals sheet, the README, and the earlier run-tally, turn-watcher, live-edit, and workspace-cdp changes.
PR: none open
Blockers:
- Real-device row 9: the build with the Approvals sheet is installed on R52T10C5SEP, 8bf09993 and b5214fc6. The Approvals sheet was checked on one phone. A prompt sent from a phone through a command-line leg has not been run yet.
- The usage chips still read the Cursor and Antigravity windows when those windows are open.
Open maintenance rows (`BUILD_PLAN.md` Local lane):
- LiteLLM floor >=1.111.0 for pool mode; disable client `api_base` and prompt/header logging (LiteLLM advisories).
Notes for the next agent:
- Rebuild and restart the host: `pnpm --filter @iris/host run build`, then `node packages/host/dist/cli.js` (port 7842).
- Rebuild the APK from `apps/phone`: `pnpm exec cap sync android`, then `./gradlew assembleDebug` in `android` (JDK 21 was used).
- Signed release: `./gradlew assembleRelease` in `apps/phone/android` signs automatically from `IRIS_UPLOAD_STORE_FILE`/`_STORE_PASSWORD`/`_KEY_ALIAS`/`_KEY_PASSWORD`, else `~/.iris-release/iris-release.jks` + `keystore-password.txt` (alias `iris-release`); unsigned when neither exists. JDK 21 (`JAVA_HOME`).
- Cursor's CLI is `%LOCALAPPDATA%\cursor-agent\agent.cmd`. Antigravity's is `%LOCALAPPDATA%\agy\bin\agy.exe`. On this PC `agent` on PATH is Grok's program, so call the CLIs by full path.
- Do not commit or push without the user's approval.
