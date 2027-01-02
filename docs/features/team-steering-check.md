# Feature: Team steering from Slack or PR threads (GAP-11)

> Gap list row GAP-11 (top 11, marked unverified). Checked on the code: a Slack message does not start a run today. The listener is left off until the owner chooses its port and allowlist (decision TS-1).

## Acceptance criteria

- ✅ Verified on the code: `startInboundWebhookServer` has no production caller, so no inbound Slack or webhook message reaches a run (`packages/host/src/inbound-server.ts`)
- ✅ A guard test fails if a production caller appears, so the decision is revisited on purpose (`inbound-wiring.test.ts`)
- 🔲 Wiring the listener is the owner's decision: the port, the allowlist, and who may start a run (TS-1)

## Smoke scenario

1. _Given_ the guard test is in place
2. _When_ the suite runs with no caller, _Then_ it passes
3. _When_ someone adds a caller, _Then_ it fails and names this doc, so the decision is made again before the listener starts

## Container map

| Layer | Path |
|-------|------|
| Listener and HMAC check (not started) | `packages/host/src/inbound-server.ts` |
| Payload parsing and allowlist (not started) | `packages/host/src/inbound-channels.ts` |
| Guard | `packages/host/src/inbound-wiring.test.ts` |

## Tests

- Automated: yes — `packages/host/src/inbound-wiring.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| Starting the listener would open a network port that can start runs | It stays off until the owner decides (TS-1) |
| The gap was marked unverified, so it could be wrong either way | Verified by a caller search and held by a guard test |
