Row: S93-03 (AGENT, done)
Branch: sprint/92-adapt
Feature doc: docs/features/adaptations.md
Last green commit: aff650f
Done in this row: Added packages/host/src/local-score.ts (whichllm MIT pattern) with recency-aware scoring, disk cache, manual override precedence, and wired localScore into model-ladder.ts and rungCandidates in ladder-plan.ts so scored local models earn a $0 rung while unscored stay free tier.
Next exact step: S93-04 (brief S92-04) — packages/host/src/engine-supervisor.ts (LLM-Manager MIT) multi-engine state machine + GPU read + llamacpp adapter.
Blockers: S93-06 stopped (ArmorerLabs/Armorer-Gauntlet HTTP 404).
