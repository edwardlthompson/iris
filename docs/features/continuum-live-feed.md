# Continuum Calendar live feed for the bots

> Handoff plan. The Iris side is built (see [Iris status](#iris-status)). The Continuum side is not started. The Continuum work below is written so you can copy this file into the Continuum Calendar repo and turn it into rows of its BUILD_PLAN. Nothing in this file is a secret, and no token or path to a credential appears in it.

## Decisions (owner, 2026-12-12)

- **Option 1 now:** Continuum writes a live `.ics` file after each sync. Iris reads it through the existing `continuum.icsPath` connector.
- **Option 2 later:** a read-only loopback JSON endpoint. It is specified below so it can be built later without a new design pass.
- **Window:** 30 days back and 60 days forward from the time of each write.
- **Repo access:** Iris could not lift its repo lock on `C:\Users\edwar\Continuum Calendar`, so nothing in that repo was changed.

## How the bots get the events

Bots cannot be pushed updates. They read on each turn, or on a scheduled bot run. So "live" means the file is current within one sync interval, and the bots say how old it is. Iris reports that age in every `calendar_events` answer that uses Continuum.

Data path:

```
Continuum sync (every 45 s while focused, plus local edits)
  -> writes  <dir>/continuum.ics              (RFC 5545, window only, recurrences expanded)
  -> writes  <dir>/continuum.ics.meta.json    ({"lastSyncedAt": ISO UTC, ...})
Iris calendar_events (source continuum)
  -> reads the .ics, then the sidecar, then prints the events and "Continuum last synced N min ago."
```

---

## Option 1: Continuum writes a live ICS file

### What exists today (read from the Continuum repo)

- `apps/desktop/src/services/syncService.ts`: incremental Google sync with `syncToken`, polling every 45 s while the window is focused.
- `apps/desktop/src/services/ics.ts`: `downloadIcsFile()`, a manual download only.
- `apps/desktop/src/data/localStore.ts`: events live in browser localStorage under `continuum.events.v1`. Nothing is written to disk except tokens (`token_vault.rs`).
- Continuum also reads CalDAV and ICS subscriptions.

### Tasks

**CI-1. ICS snapshot builder (pure, testable).** Add `apps/desktop/src/services/icsSnapshot.ts` (or a Rust module if the event list is moved to Rust, see CI-2). Input: the events, `now`, and a window. Output: one RFC 5545 string.
- Keep events whose occurrence overlaps `[now - 30 d, now + 60 d]`.
- Expand recurrences inside the window in Continuum, not in Iris. Iris can expand the simple rules (see Iris status), but it does not read `EXDATE` or `RECURRENCE-ID` overrides. Expanding here gets exceptions right.
- Write all-day events as `VALUE=DATE`, timed UTC events with a `Z` suffix, and TZID-zoned events with a `TZID` parameter.
- Escape `\`, `;`, `,` and newlines in text. Fold lines at 75 octets.
- Give each occurrence a stable `UID` (the event id plus the occurrence start), and write `DTSTAMP` in UTC.
- Do not write attendees, notes, conference links or tokens unless a setting asks for them (CI-5).
- Tests: escaping, folding across a multi-byte character, all-day, UTC, TZID, an exception date removing one occurrence, a window edge case (an event ending exactly at the window start is out).

**CI-2. Get the events where the Rust side can read them.** Events currently live in localStorage, which only the webview can read. Choose one:
- (a) The webview builds the snapshot and sends the string to a Tauri command. Smaller change, and it needs the webview running. Recommended for v1.
- (b) Move the event list into a Rust-readable store. Larger, and it's needed later for option 2 anyway.
- Tests: the command rejects an empty or oversized payload (cap at 20 MB, the Iris limit) and returns an error without touching the old file.

**CI-3. Atomic write with a sidecar.** Add a Tauri command `publish_ics_snapshot(ics: String, meta: String)`.
- Write `continuum.ics.tmp` in the same folder, flush it, then rename it over `continuum.ics`. Iris must never see a half-written file.
- Write the sidecar the same way, after the `.ics` rename. `lastSyncedAt` is the time the sync finished, in ISO UTC.
- On a failed sync, do not touch either file. The old `lastSyncedAt` then makes the bots report staleness, which is correct.
- Output folder: a per-user app data folder (for example `%APPDATA%\Continuum\export\`). Create it with user-only permissions.
- Tests: rename replaces the old file, a failed write leaves the old file intact, the sidecar is never newer than the `.ics`.

**CI-4. Hook it to the sync loop.** In `syncService.ts`, after each successful sync pass, build the snapshot and call CI-3.
- Also publish after a local edit, debounced to about 2 s, and once at app start.
- Do not publish while a sync is still running. Publish after it finishes.
- Tests: publishes after a successful sync, skips when a sync fails, skips when publishing is switched off (CI-5), debounce coalesces three edits into one write.

**CI-5. Setting.** A "Publish calendar for Iris" switch in settings, default on for owners who have the Iris connector, plus a read-only display of the output path so it can be copied into Iris's `connectors.json`.
- Tests: the switch persists, the path shown matches the path written.

**CI-6. Privacy note.** Event titles and locations go into a local file that any process under the same user can read. Say so in the settings text. Remind the owner that a cloud bot reads that text and sends it to its model provider. Local bots do not.

**CI-7. Docs.** Add a `docs/features/continuum-iris-feed.md` in Continuum that gives the file names, the window, the sidecar format and the `connectors.json` line:

```json
"continuum": { "icsPath": "C:\\Users\\<you>\\AppData\\Roaming\\Continuum\\export\\continuum.ics" }
```

### Sidecar format (fixed, Iris reads this)

```json
{
  "schemaVersion": 1,
  "lastSyncedAt": "2026-12-12T17:30:00Z",
  "windowStart": "2026-11-12T17:30:00Z",
  "windowEnd": "2027-02-10T17:30:00Z",
  "eventCount": 42
}
```

Iris needs only `lastSyncedAt`. The other fields are for humans and future use.

---

## Option 2 (later): read-only loopback endpoint

Build this after option 1 has run for a while. It removes the file-age gap for bots that run often.

**CI-8. Loopback server.** Continuum serves JSON on `127.0.0.1` only, on a random free port written to a per-user file. Model it on `oauth.rs`, which already uses a loopback listener.
- Bind to `127.0.0.1`, never `0.0.0.0`.
- Reject any request whose `Host` header is not `127.0.0.1:<port>` or `localhost:<port>`. This blocks DNS rebinding.
- No CORS headers. Browsers on other origins get nothing.
- Tests: wrong `Host` is rejected, the server does not listen on a non-loopback address, and a request without a token gets 401.

**CI-9. Token.** Generate a random bearer token at first run. Store it in `token_vault.rs` (the existing encrypted store), not in a plain file. Compare it in constant time. Never log it.
- Tests: a wrong token gets 401, a correct token gets 200, the token is absent from logs and error bodies.

**CI-10. Endpoints.**
- `GET /v1/status` returns `{ "lastSyncedAt": "...", "eventCount": n }`.
- `GET /v1/events?from=<ISO>&to=<ISO>` returns the events overlapping `[from, to]`, with recurrences expanded. Cap the range at 62 days, and reject anything else with 400.
- Tests: range cap, bad dates, empty result, expanded recurrences, the same output as the ICS snapshot for the same window.

**CI-11. Iris connector.** Iris adds an HTTP mode to the `continuum` connector: `{ "url": "http://127.0.0.1:<port>", "tokenFile": "<path>" }`. The token is read from the file and never logged. This is an Iris change (see Iris status).

---

## Iris status

Built and tested in this repo (`packages/host/src/connectors/`):

- **Recurring events.** `expandIcsEvents` expands `FREQ=DAILY`, `WEEKLY` (with `BYDAY`), `MONTHLY` and `YEARLY`, with `INTERVAL`, `COUNT` and `UNTIL`. A monthly event on the 31st skips months without one. Leap-day yearly events repeat only in leap years. Unknown rules keep their first occurrence, as before.
- **Freshness.** `syncNote` reads the sidecar `<icsPath>.meta.json` and adds a line to each Continuum answer: "Continuum last synced 30 min ago." After two hours it says the events may be out of date. A missing or broken sidecar says the sync time is unknown.
- **Not read yet:** `EXDATE`, `RECURRENCE-ID` overrides, `RRULE` frequencies other than the four above, and `BYMONTHDAY`/`BYSETPOS`. Continuum's expanded output (CI-1) avoids needing these.
- Checks run: `vitest` for `src/connectors`, `eslint`, `prettier --check`, `tsc -p packages/host --noEmit`.

Option 2 in Iris (CI-11) is not built.

---

## Acceptance criteria

- ✅ Iris reads a live `.ics` and sidecar written by Continuum, expanding recurrences within a 30 d back / 60 d forward window.
- ✅ Bots see "Continuum last synced N min ago" and get a staleness warning after 2 hours.
- ✅ Unknown recurrence rules fall back to the first occurrence without crashing.
- 🔲 Continuum publishes the ICS snapshot after each sync and after local edits (debounced 2 s).

## Smoke scenario

1. _Given_ Continuum has synced Google Calendar events and the "Publish calendar for Iris" setting is on
2. _When_ Continuum finishes a sync pass
3. _Then_ `continuum.ics` and `continuum.ics.meta.json` are atomically written to the export folder, and Iris reads them with a fresh `lastSyncedAt`

## Container map

| Layer | Path |
|-------|------|
| Iris ICS reader (built) | `packages/host/src/connectors/ics.ts` |
| Iris recurrence expander (built) | `packages/host/src/connectors/` |
| Iris sidecar reader (built) | `packages/host/src/connectors/` |
| Continuum ICS snapshot builder (to build) | `apps/desktop/src/services/icsSnapshot.ts` (new) |
| Continuum Tauri publish command (to build) | `apps/desktop/src-tauri` |
| Continuum sync hook (to build) | `apps/desktop/src/services/syncService.ts` |
| Continuum settings (to build) | `apps/desktop/src` (settings UI) |
| Feature doc | `docs/features/continuum-live-feed.md` |

## Tests

- Automated: yes. Iris side: `vitest` for `src/connectors` covers recurrence expansion (DAILY, WEEKLY with BYDAY, MONTHLY, YEARLY), INTERVAL/COUNT/UNTIL, month-31 skip, leap-year handling, and unknown-rule fallback. Sidecar freshness tests verify the "last synced N min ago" line and the 2-hour staleness warning.
- Continuum side (to be written): snapshot builder tests for escaping, line folding across multi-byte characters, all-day/UTC/TZID events, EXDATE exception removal, and window edge cases.

## Fallback validation

- Why tests are not feasible: N/A, automated tests exist for the Iris side.
- Commands, from the Iris repo root:
  - `npx vitest run packages/host/src/connectors` — recurrence expansion and sidecar freshness tests.
  - `npx tsc --noEmit -p packages/host/tsconfig.json` — type check.
  - `scripts/verify.sh` — full gate.

## Continuum BUILD_PLAN rows (paste into Continuum's BUILD_PLAN.md)

- 🔲 [AGENT] **CI-1** ICS snapshot builder for the bots: window 30 d back and 60 d forward, recurrences expanded in Continuum, escaping and folding per RFC 5545. Tests as in this file. Scope: apps/desktop/src/services/icsSnapshot.ts (new)
- 🔲 [AGENT] **CI-2** Get the events to the publisher: the webview builds the snapshot and a Tauri command takes it (v1). Scope: apps/desktop/src-tauri (new command), apps/desktop/src/services
- 🔲 [AGENT] **CI-3** Atomic publish of `continuum.ics` and `continuum.ics.meta.json` (temp file then rename, sidecar after). Scope: apps/desktop/src-tauri
- 🔲 [AGENT] **CI-4** Publish after each successful sync, after local edits (debounced 2 s) and at app start. Scope: apps/desktop/src/services/syncService.ts
- 🔲 [AGENT] **CI-5** "Publish calendar for Iris" setting and the output path display. Scope: apps/desktop/src (settings)
- 🔲 [HUMAN] **CI-6** Confirm the privacy wording for CI-5 and the default on/off (see CI-6 in this file)
- 🔲 [AGENT] **CI-7** Continuum-side docs and the `connectors.json` line. Scope: docs/features/continuum-iris-feed.md (new)
- 🔲 [AGENT] **CI-8** Loopback JSON server on 127.0.0.1 with Host-header check (option 2, later). Scope: apps/desktop/src-tauri
- 🔲 [AGENT] **CI-9** Bearer token in the token vault, constant-time compare, never logged (option 2, later). Scope: apps/desktop/src-tauri/src/token_vault.rs
- 🔲 [AGENT] **CI-10** `GET /v1/status` and `GET /v1/events` with a 62-day cap (option 2, later). Scope: apps/desktop/src-tauri
- 🔲 [AGENT] **CI-11** Iris HTTP mode for the continuum connector (option 2, later). This row is in the Iris repo: BUILD_PLAN in Iris.
