# Feature: device pairing and approval

Status: built and tested in this checkout, not committed and not deployed. The running host still uses the host fingerprint as its code and pairs without asking. The new rules take effect at the next host restart, and the phones get the new screens from their next install. Both need the owner's yes.

## Policy

- A phone that is not paired yet gives a six-digit code. The code changes every ten minutes, and it changes when a phone uses it. A code that is old, used or replaced is refused with its own reason.
- A new phone is held until the PC allows it. The PC shows the request with the phone's name and a two-minute window to answer. A denial, or no answer in time, refuses the phone. Nothing is paired without Allow.
- The PC's own window pairs without asking, because it runs on this computer and not over the network. Its pairing does not use up the code.
- The device list is for the PC only. Any other socket that asks for it, or for a change to it, is refused with `pc_only`. The list never holds a token.
- Remove closes the phone's connection, deletes its record and its picture key. The phone's saved token no longer pairs.
- A phone that is held for approval is not asked again over another address. A decision by the PC is final for every address the phone tries.

## Acceptance criteria

- ✅ A code is six digits from a random source, expires after ten minutes, and is replaced when a phone uses it. A copied code works once. (`pair-code.test.ts`)
- ✅ The code file the PC reads is written in order, so the last code published is the one left on disk. (`pair-code-file.test.ts`)
- ✅ A valid code from a new phone gets `pair_pending` and no token until the PC answers. Deny gives `pair_denied`. No answer in 120 seconds gives `pair_timeout`. A phone that goes away drops its request. (`control-approval.test.ts`, `pending-approvals.test.ts`)
- ✅ At most five requests wait at once. The next is refused with `too_many_pending`. (`pending-approvals.test.ts`)
- ✅ The PC's own window pairs without approval and does not use up the code. A connection from loopback that carries no tunnel header is the PC's own window. (`control-approval.test.ts`, `pc-connection.test.ts`)
- ✅ Expired, used, replaced and wrong codes are refused with `code_expired`, `code_used`, `code_replaced` and `fingerprint_mismatch`. (`control-approval.test.ts`)
- ✅ Only the PC's own window can list devices, decide a request, remove a device or make a new code. Other sockets get `pc_only`. (`control-approval.test.ts`)
- ✅ The list gives each device's id, label, paired time, last-seen time, whether it is connected and whether it has a picture key. It never gives a token. The id is a hash of the token. (`devices-admin.test.ts`, `control-approval.test.ts`)
- ✅ Remove closes the phone, deletes its record and its picture key, and its saved token fails afterwards. (`control-approval.test.ts`, `devices-admin.test.ts`, `media-recipients-device.test.ts`)
- ✅ A SPAKE2 pairing waits for approval too, and its token is sealed under the SPAKE2 key. (`control-approval.test.ts`)
- ✅ The phone sends a name with its code, shows "Waiting for approval on your computer" while it waits, stops on the PC's answer, and tells the user the reason for each refusal. (`secure-channel-approval.test.ts`, `devices-model.test.ts`)
- ☐ The Devices row appears in Settings only on the PC's own console. Checked by the smoke scenario, not by a test.
- ☐ A real phone waits, is allowed, and is removed on the hardware. Checked by the smoke scenario, not by a test.

## Smoke scenario

1. On the PC, open Settings, then Devices. A six-digit code shows with a countdown.
2. On a phone on the home network, open Iris and enter the code. The phone says it is waiting for approval.
3. The PC lists the phone under Waiting for approval, with its name. Tap Allow. The phone pairs, and the phone appears under Paired devices as connected.
4. Enter an old code on a second phone. It is refused as replaced, used or expired. Tap Deny on a waiting phone. That phone says the computer declined it.
5. Tap Remove, then Tap again to remove. The phone disconnects, and its saved token no longer pairs.
6. A code sent through a tunnel is refused with `code_needs_lan`, as before.

## Container map

- `packages/host/src/pair-code.ts`: the rotating six-digit code, its check, spend, refresh and expiry.
- `packages/host/src/pair-code-file.ts`: writes `pair-code.json` for the PC's auto-pair, one write after another.
- `packages/host/src/pending-approvals.ts`: the held requests, with allow, deny, timeout and drop.
- `packages/host/src/devices.ts`: device ids, labels, the list and removal.
- `packages/host/src/media-recipients.ts`: picture keys linked to a device, and removal by device.
- `packages/host/src/control-auth.ts`: `isPcConnection`, which tells the PC's own window from the network.
- `packages/host/src/control.ts`: approval in the code path and the SPAKE2 path, the PC-only messages, and `pcConsole` on `paired`.
- `packages/host/src/runtime.ts` and `packages/host/src/cli.ts`: the code store and its file. The banner prints the live code.
- `apps/phone/www/secure-channel.js`: pairing with a label, the pending state and the reasons.
- `apps/phone/www/devices-model.js`: the device name from its browser agent, the countdown and time ago.
- `apps/phone/www/devices-sheet.js`: the PC's Devices sheet, built with text only.
- `apps/phone/www/boot.js` and `apps/phone/www/settings-sheet.js`: the label, the waiting status, the stop on a decision and the Devices row (PC only).
- `apps/phone/www/sw.js`, `app-version.js` and `index.html`: shell cache and UI version 402, and `boot.js?v=97`.

## Design

- The code is `randomInt` over 0 to 999999, padded to six digits. Production never uses the fingerprint as the code.
- A phone's request is held with the phone's socket. The hold ends on Allow, Deny, the 120-second window, or the phone's disconnection. On Allow, the host issues the token, labelled with the phone's name, and then sends `paired`. For SPAKE2, the session key is set first, so `paired` is sealed.
- A device's id is the first 16 hex digits of the SHA-256 of its token. The id is what the PC sees and what Remove names.
- Reasons the phone can get: `fingerprint_mismatch` (wrong code), `code_expired`, `code_used`, `code_replaced`, `pair_denied`, `pair_timeout`, `too_many_pending`, `pc_only`. Each has a sentence in `pairFailureMessage`.
- A phone that is held keeps its socket open for the window. Before a decision, an unpaired socket is not closed for idleness.
- Phone names come from the phone's browser agent, for example "Android 17 · CPH2655". A label that a phone sends is trimmed to 60 characters with control characters removed. The PC's own window is named "This computer".

## Tests

Automated: yes

Host

- `pair-code.test.ts`: issue, ok and wrong checks, expiry, spend and refresh.
- `pair-code-file.test.ts`: the file's contents, the loopback fallback, and the last code winning.
- `pending-approvals.test.ts`: allow, deny, the timeout, the five-request limit, a dropped request, and an unknown id.
- `devices-admin.test.ts`: the id is not the token, the list has no token, removal takes one device, and label cleaning.
- `media-recipients-device.test.ts`: removal takes only that device's keys, and a re-sent key links to the new device.
- `pc-connection.test.ts`: loopback without a tunnel header is the PC; anything else is not.
- `control-approval.test.ts`: the whole flow over the control handler, with fake sockets.
- `control-pair.test.ts`, `control-keepalive.test.ts`, `control-loopback.test.ts`, `control-host-error.test.ts`, `control-host-restart.test.ts`, `control-remote-access.test.ts`: pairing and the rest of the control plane, run with `requireApproval: false`, since they are not about the approval step.

Phone

- `secure-channel-approval.test.ts`: the wait, a denial, the approval window, the failure sentences, and the label in the code reply.
- `devices-model.test.ts`: the device name from the agent, the countdown and time ago.
- `devices-sheet.test.ts`: the code in two halves with its countdown, a name shown as text and never as markup, Allow and Deny sent, and Remove only on the second tap.
- `images-sealed.test.ts`: the shell cache and UI version move together (402).

## Fallback validation

Run `node node_modules/vitest/vitest.mjs run packages/host/src/control-approval.test.ts packages/host/src/pair-code-file.test.ts apps/phone/src/secure-channel-approval.test.ts`, then `bash scripts/check-feature-specs.sh` and `bash scripts/check-file-limits.sh`.
