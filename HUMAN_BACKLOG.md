# Human Backlog

> Items automation attempted during autonomous `/build` but could not complete. BUILD_PLAN rows stay open until a human finishes them.

| Deferred | Sprint | Owner | Task | Reason |
|----------|--------|-------|------|--------|
| 2026-12-01 | Sprint 33 — Device checks and owner steps | ADB | Live view on the phone and tablet: a 5,000-line run scrolls without a stall, and the pace is 34 characters a second over LAN and Cloudflare tunnel — scope: devices/ | Needs manual multi-device scroll and tunnel pace verification. |
| 2026-12-01 | Sprint 33 — Device checks and owner steps | ADB | Six hours in the background, then a cold start after a process kill, on the phone — scope: devices/ | Needs six hours of wall time on device. |
| 2026-12-01 | Sprint 33 — Device checks and owner steps | ADB | On `<phone-serial>`: check the "Sent as" line (row 28), release confetti and cheer (row 34) with a replayed release fixture, and gated `/ship` hold without sending a live push — scope: devices/ | Needs owner visual check on device. |
| 2026-12-01 | Sprint 33 — Device checks and owner steps | HUMAN | Composer with a screen reader (TalkBack), 30-second screen-timeout keep-awake and sleep check, and touch-feedback-off haptics — scope: devices/ | Needs owner present to toggle Android system settings. |
| 2026-12-01 | Sprint 33 — Device checks and owner steps | HUMAN | Play Console: declare `remoteMessaging` and `dataSync` before the first store release — scope: docs/features/android-background-link.md | Outward-facing store declaration owned by maintainer. |
| 2026-12-02 | Release hygiene | HUMAN | GitHub Settings → Actions → General: enable "Allow GitHub Actions to create and approve pull requests" for Release Please, and upload locally signed desktop/Android installers when desired — scope: .github/workflows/ | Requires repository admin UI and local release keystore. |
