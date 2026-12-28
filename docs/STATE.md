Row: Complete — OpenBot, OpenSandbox, CodeGraph, and Replit Free Mode leg integrated
Branch: main
Feature doc: docs/features/adaptations.md
Last green commit: 9d688ad (next commit adds OpenBot/OpenSandbox/CodeGraph/Replit integrations)
Done in this row: Recorded verified MIT/Apache-2.0 licences & pinned SHAs in `NOTICE`, `docs/features/adaptations.md`, and `docs/INSPIRATION.md`; added OpenBot clean-room chat/schedule parity (`openbot-steer.ts`, `openbot-policy.ts`, `openbot-routines.ts`) wired into `bot-run.ts`, `triggers/routines.ts`, and `control-bot-extras.ts`; added OpenSandbox lifecycle/egress client with local `os-sandbox.ts` fallback (`opensandbox.ts`); added CodeGraph incremental knowledge graph, answer-freshness validator, and explore-dedup cache (`codegraph.ts` + `docs/MCP_RECIPES.md`); added honest UI-handoff `replit` leg (`replit-leg.ts` + `LEG_CATALOG` in `legs.ts`). Added 20 unit tests; all 38 targeted tests, ESLint, `@iris/host` build, and `typecheck` pass.
Next exact step: Optional push/release approval, or address external blockers (Android 18 device/BIOS, alternate source for `S93-06`).
Blockers: Android 18 Beta 2 (needs device or BIOS SVM for AVD); `S93-06` (`ArmorerLabs/Armorer-Gauntlet` HTTP 404).
