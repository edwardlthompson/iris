# State

Last completed: Sprints 21–40 (`v0.5.0`, 2026-12-02) archived in `COMPLETED_TASKS.md` (following `v0.4.0` on 2026-11-30).
Current work: `v0.5.0` release on `main` (frontier model ladder view, prompt shaping with "Sent as", SPAKE2 host pairing, sealed control channel, Cloudflare tunnel remote access, release watch and celebration, slash preview and command glossary, OpenRouter ZDR defaults, LiteLLM >=1.111.0 floor, and pnpm 12.25.1).
Next: work the `BUILD_PLAN.md` Local agent lane (Grok Build Cursor-adapter verification, Windows `claude.cmd` spawn without `shell: true`, Antigravity terms §6 guardrails, client-side `pair_spake2`, Claude phone approval routing, and Capacitor 9 migration plan).
Branch in progress: `main`
PR: none open
Blockers:
- Remaining physical-device soak/TalkBack checks and GitHub Actions PR creation toggle are listed under `Device & Owner Checks (post-0.5)` in `BUILD_PLAN.md` and `HUMAN_BACKLOG.md`.
Notes for the next agent:
- Rebuild and restart the host: `pnpm --filter @iris/host run build`, then `node packages/host/dist/cli.js` (port 7842).
- Rebuild the APK from `apps/phone`: `pnpm exec cap copy android`, then `./gradlew assembleDebug` in `android` (JDK 21).
- Signed release: `./gradlew assembleRelease` in `apps/phone/android` signs automatically when `IRIS_UPLOAD_STORE_FILE` or `~/.iris-release/iris-release.jks` is present; unsigned otherwise (JDK 21).
- Cursor's CLI is `%LOCALAPPDATA%\cursor-agent\agent.cmd`. Antigravity's is `%LOCALAPPDATA%\agy\bin\agy.exe`. Call the CLIs by full path on Windows.
- Do not commit or push without the user's approval.
