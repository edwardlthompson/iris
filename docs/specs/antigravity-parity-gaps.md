# Antigravity parity gaps (2026-12-06)

Checked against Cursor, Claude Code, and Grok Build coding legs, plus Iris owner bots.

## Closed in this pass

| Gap | Resolution |
| --- | --- |
| Stale `ANTIGRAVITY_CAPABILITIES` (`headless:false`, `quotaReporting:false`, `effortSelect:false`) | Synced to CLI reality: headless ACP, usage quota, `thought_level` effort |

## Still open (coding leg)

| # | Gap | Scope |
| --- | --- | --- |
| A1 | Phone Allow/Deny before edits over ACP — Plan mode blocks instead of asking | `cli-leg-specs.ts`, ACP modes |
| A2 | Antigravity presets (`always-proceed` / `proceed-in-sandbox` / `request-review` / `strict`) unused | `cli-leg-specs.ts` |
| A3 | Conversation Management API / history list for CLI runs | `cli-sessions.ts`, `unified-chat.ts` |
| A4 | Steer mid-run (Claude only today) | `cli-leg-prompt.ts` |
| A5 | Image input over ACP | waits on agent ACP support |
| A6 | Dynamic Workflows `/verify` fan-out | `packages/adapter-antigravity/docs/verify-fanout.md` |
| A7 | Live Stop exercised on device | shared with other CLI legs |

## Still open (Iris bots ↔ coding legs)

| # | Gap | Scope |
| --- | --- | --- |
| B1 | Phase 7.7: repo bot delegates to coding leg (incl. Antigravity) | `bot-run.ts`, `cli-leg-prompt.ts` |
| B2 | Wire GitHub + browser tools into bot tool defs | `bot-tool-defs.ts`, `pool-tools.ts` |
| B3 | Teach-a-task 4d | spec only |

## Deferred by design

Webhooks, meetings, multi-user Team Bots, enterprise inference hooks, bot image generation. Terms §6: never reuse Antigravity OAuth as a raw model pool key.

## Close order

1. Keep capability table truthful (done)
2. B1 leg delegate when bot→agent handoff is scheduled
3. A2 presets if ACP still lacks phone edit asks
4. A3/A4/A7 with shared CLI polish
