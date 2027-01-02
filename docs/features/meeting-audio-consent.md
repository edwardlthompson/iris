# Feature: Meeting audio capture with consent (GAP-08)

> Gap list row GAP-08 (top 8). Host-side rules for recording a meeting: a confirmed consent, local audio, and deletion of raw audio after its transcript. The phone recorder is not built.

## Acceptance criteria

- ✅ A consent needs the meeting id, a title, a time, everyone-notified confirmed, and `scope: local` (`meeting-consent.test.ts`)
- ✅ A consent lapses after 24 hours, so a new meeting needs a new confirmation (`meeting-consent.test.ts`)
- ✅ Raw audio is deleted only after the transcript is written and `keepAudio` is off; a missing file is not an error (`meeting-consent.test.ts`)
- 🔲 The phone recorder is not built (`apps/phone/www/meeting-recorder.js` does not exist); it needs a device test
- 🔲 No control message or storage for consent yet

## Smoke scenario

1. _Given_ a consent record with everyone notified and the scope local
2. _When_ a capture is checked, _Then_ it is allowed while the consent is under 24 hours old
3. _When_ the transcript is written, _Then_ the raw audio file is removed, unless the owner chose to keep it

## Container map

| Layer | Path |
|-------|------|
| Consent check, capture gate, audio disposition | `packages/host/src/meeting-consent.ts` |
| Phone recorder (not built) | `apps/phone/www/meeting-recorder.js` |

## Tests

- Automated: yes — `packages/host/src/meeting-consent.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| Audio could leave the machine | `scope` must be `local`, and the module has no network code |
| A stale confirmation could allow a new meeting | The consent lapses after 24 hours |
| A failed transcript could lose the audio | Audio is kept unless the transcript was written |
