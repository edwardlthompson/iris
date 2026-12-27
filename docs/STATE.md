Row: S92-02 (AGENT, done)
Branch: sprint/91-llamacpp
Feature doc: docs/features/llamacpp-leg.md
Last green commit: eb51cfb
Done in this row: Built packages/host/src/llamacpp-server.ts supervisor (locate binary, detached spawn with log under ~/.iris/logs/, /health + /v1/models check, 90s timeout returning last 40 lines, single-instance reuse per port, tree kill on stop) + unit tests.
Next exact step: S92-03 (brief S91-03) — packages/host/src/llamacpp-flags.ts canonical argv, context/port clamps.
Blockers: none (S92-10 will stop on absent llama-server.exe unless installed on PC)
