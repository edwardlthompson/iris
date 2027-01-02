# Feature: Project checks sheet (FU-02, FU-06 consent screen)

> Phone screens for specs, the reviewer fix, the security scan, deploy watches and meeting consent. The host messages already existed (GAP-03, GAP-04, GAP-06, GAP-07, GAP-08). The recorder for meetings (FU-06) waits on the paired phone, so it is parked on that prerequisite.

## Acceptance criteria

- ✅ Specs: the list, one spec's requirements and design (kept inside their text boxes), its approvals, create, save text, and approve the next stage (`spec_list`, `spec_get`, `spec_create`, `spec_edit`, `spec_approve` in `control-code-extras.ts`)
- ✅ Reviewer: runs the review of the current diff; each finding has its own Fix button, and the fix sends only that finding (`bugbot_review`, `bugbot_fix`)
- ✅ Security scan: runs the scan; posting the findings to the pull request needs a confirm on the phone and `confirm: true` on the host (`security_scan`, `security_scan_post`; decision PC-1)
- ✅ Deploy watches: the list, and add a watch by URL with an optional repo (`deploy_watch_list`, `deploy_watch_add`)
- ✅ Meeting consent: record consent with local scope, the owner's time and explicit booleans; check it; revoke it. The status says whether raw audio is kept (`meeting_consent_give`, `meeting_consent_status`, `meeting_consent_revoke`; decision PC-1)
- ✅ Every host string is escaped, and each reply refreshes only its own section, so typed values survive a reply
- ⏸ FU-06 recorder itself — needs the paired phone's microphone (ADB)

## Smoke scenario

1. _Given_ a spec folder with one spec, _when_ the owner taps Project checks, then opens the spec in the list, _then_ the title, the approvals and the next stage are shown.
2. _Given_ a review with a finding, _when_ the owner taps Fix on that finding, _then_ `bugbot_fix` is sent with that finding and nothing else.
3. _Given_ a scan with findings, _when_ the owner taps Post and confirms, _then_ `security_scan_post` is sent with `confirm: true`. If the owner cancels, nothing is sent.
4. _Given_ a meeting ID and both boxes ticked, _when_ the owner records consent, _then_ the status line shows the consent and whether the raw audio is kept.

## Container map

| Layer | Path |
|-------|------|
| Renderers and message builders | `apps/phone/www/project-checks-sheet.js` |
| Sheet wiring and replies | `apps/phone/www/boot.js` (`openProjectChecks`, `setProjectCheckSection`, the reply branches) |
| Entry button (Bots tab) | `apps/phone/www/bots-tab-form.js`, `apps/phone/www/bots-tab.js` (`projectChecks`) |
| Host replies | `packages/host/src/control-code-extras.ts` (`spec_*`, `bugbot_*`, `security_scan*`, `deploy_watch_*`, `meeting_consent_*`) |

## Tests

- Automated: yes — `apps/phone/src/project-checks-sheet.test.ts`, `apps/phone/src/boot-no-undef.test.ts`, `packages/host/src/meeting-consent.test.ts`, `packages/host/src/meeting-consent-store.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

- The click wiring in `boot.js` has no automated test. The renderers and builders do. The sheet has not been looked at in a browser or on a phone, and that check is still to do.
- The sheet does not record a meeting. FU-06 stays parked until the paired phone can capture audio.
