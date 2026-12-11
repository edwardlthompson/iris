# Feature: Cloud Mode (Pure API)

## Pitch

When the Iris host on the PC is unreachable, the phone, PWA and desktop can keep working by calling cloud
APIs directly. The user chooses the mode. Iris never switches to cloud by itself unless the user has chosen Auto
and confirmed it.

## Modes

| Mode  | Badge       | Behaviour                                                                 |
| ----- | ----------- | ------------------------------------------------------------------------- |
| Local | green PC HOST | PC host only. Never uses cloud agents or cloud APIs. **Default.**       |
| Cloud | warning CLOUD MODE | Always cloud paths. Bills the user's cloud accounts.               |
| Auto  | amber AUTO  | Local while the host is reachable. Asks before switching to cloud.        |

## Status

The pure model is in `apps/phone/www/cloud-mode-model.js`. It is done and tested.

- Mode values and the default (Local). Unknown or missing values fall back to Local, so a fresh install never starts in Cloud.
- Confirmation rules: entering Cloud or Auto from Local always asks. Moving between Cloud and Auto asks only when "confirm every time" is on.
- Badge text and tone for the header pill.
- Persistence: `loadCloudMode(storage)` and `saveCloudMode(storage, mode)` use the `iris.cloudMode` key in `localStorage`. Boot loads the saved mode through `apps/phone/www/boot.js`. Storage errors fall back to Local.

Not built yet (open rows in `BUILD_PLAN.md` under "Cloud Mode (Pure API)"): the always-visible badge and confirmation
modal in the UI, host-unreachable detection, the cloud adapters (coding, chat, schedule, image), cloud-mode routing,
and budget meters.

## Acceptance criteria

- Default mode is Local. A fresh install never starts in Cloud.
- Cloud and Auto require confirmation when entered from Local.
- The active mode is visible at all times.
- In Cloud mode, a new prompt, chat message, schedule job or image request is routed by the existing classifier to the
  best-ranked cloud path (AA score, API capabilities, remaining budget).
- A chosen cloud path stays locked for that work item until the user switches or the work ends.
- Per-path usage is visible, and near-exhaustion shows a notice that lets the user stop and move on.
- With the host offline, a coding prompt against a GitHub repo, a chat, a schedule bot and an image request each complete through a cloud path.
- A cost warning shows before the first cloud run of a session.

## Out of Scope

- Full local tool parity (arbitrary shell, local filesystem) in Cloud mode.
- Automatic workspace sync or live editing of local files.
- Running a second Iris host anywhere.
- Automatic failover between cloud paths while a work item is locked.
- Cloud products beyond the providers already used or easily added for coding, chat and image.

## Smoke scenario

1. Fresh install (no `iris.cloudMode` key): the header pill reads PC HOST, and no cloud call is made.
2. Pick Cloud from the mode control: a confirmation appears before the mode changes.
3. Reload the app: the saved mode loads through `boot.js`. If storage throws, the app falls back to Local.

## Container map

| Layer | Path |
|-------|------|
| Pure mode model (default, cleaning, confirmation, badge, persistence) | `apps/phone/www/cloud-mode-model.js` |
| Boot load of the saved mode | `apps/phone/www/boot.js` |
| Tests | `apps/phone/src/cloud-mode-model.test.ts` |

## Tests

Automated: yes

- `apps/phone/src/cloud-mode-model.test.ts`: default, mode cleaning, confirmation rules, badge, hint, and persistence (including storage that throws).

## Fallback validation

```
cd apps/phone && npx vitest run src/cloud-mode-model.test.ts
pnpm exec prettier --check docs/features/cloud-mode.md apps/phone/www/cloud-mode-model.js apps/phone/src/cloud-mode-model.test.ts
bash scripts/check-feature-specs.sh
pnpm exec prettier --check docs/features/cloud-mode.md apps/phone/www/cloud-mode-model.js apps/phone/src/cloud-mode-model.test.ts
```
