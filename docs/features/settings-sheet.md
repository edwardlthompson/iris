# Feature: settings-sheet

Sprint 23, rows 7–8 in `BUILD_PLAN.md`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Why

The settings sheet was laid out for portrait only, and the desktop app had no way to see or change its notification and background settings:

- In landscape, each hint stacked under its name, so the rows were tall and the sheet scrolled sooner.
- Below 360 px, the hints wrapped beside the names and squeezed them.
- The Permissions row appeared only in the Android app, because `boot.js` passed `onPermissions` only when `isNativeApp()` was true. The desktop app had no row at all.

## Acceptance criteria

- ✅ Row 7: every settings row has a name of one or two words (`apps/phone/src/settings-rows.test.ts`).
- ✅ Row 7: every fixed hint is under 40 characters. The longest is "start clean in the locked repo" (30).
- ✅ Row 7: in landscape, the hint sits on the name's row, right-aligned, on one line, and ends in an ellipsis when it is too long. Measured at 740 × 360: the hint is 3 px below the name's top, is not clipped, and is right-aligned.
- ✅ Row 7: in portrait, the hint is 12 px and sits under the name. Measured at 360 × 740: 12 px, 34 px below the name's top, not clipped.
- ✅ Row 7: under 360 px the hints are hidden and the names keep the row. Measured at 340 × 700: no hint is shown.
- ✅ Row 7: each row is at least 44 px tall (`.setRow { min-height: 44px }`). Measured: 85 px in portrait, 47 px in landscape.
- ✅ Row 7: the sheet spans the window's full width (no `max-width` on `#sheet`). Measured at 360, 740 and 1100 px.
- ✅ Row 7: no horizontal page scroll at 340, 360, 740 or 1100 px.
- ✅ Row 8: on the desktop app, the settings sheet has a Permissions row. On Android it still opens onboarding (`boot.js`, `onPermissions`).
- ✅ Row 8: Notifications shows its state: Allowed, Blocked for this app, Not asked yet (tap to allow), or Not available in this window. Tapping "Not asked yet" calls `Notification.requestPermission()`. Measured in the built-in browser pane, which denies notifications: the row reads "Blocked for this app" and is not tappable.
- ✅ Row 8: Keep awake turns off and on with a tap, and is saved as `iris.keepAwake` (on by default). Measured: a tap removes the tick and saves "off"; a second tap saves "on".
- ✅ Row 8: Sounds turns off and on with a tap, and is saved as `iris.sounds` (on by default). When Sounds is off, turn-finished notifications are sent with `silent: true` (`notificationOptions` in `desktop-permissions.js`, used by `notifyShade` in `boot.js`).
- 🔲 Row 8: the desktop app shows the sheet and works. The desktop app was not launched in this sprint, to avoid disturbing a running install.
- 🔲 Row 8: the chime really stops on Windows when Sounds is off. Depends on the platform honouring `silent`. Not checked on a device.
- i18n: N/A. The sheets use the English labels in code, as before.

## Smoke scenario

1. _Given_ the phone app is open in a 360 × 740 window
2. _When_ the user opens Settings
3. _Then_ each row has a one- or two-word name with its hint under it, the page does not scroll sideways, and turning the window to landscape moves each hint to the name's row
4. _And_ on the desktop app, Settings → Permissions lists Notifications, Keep awake and Sounds, and a tap on Keep awake removes the tick and a second tap restores it

## Container map

| Layer | Path |
|-------|------|
| View (settings rows and their layout) | `apps/phone/www/css/remote-a.css` (`.setRow` and its landscape, portrait and under-360 px rules), `apps/phone/www/settings-sheet.js` (`row()` adds `setRow`) |
| Logic (Permissions rules and saved settings) | `apps/phone/www/desktop-permissions.js` |
| Wiring | `apps/phone/www/boot.js`: the desktop branch of `onPermissions`; `notifyShade` options |
| Tests | `apps/phone/src/settings-rows.test.ts`, `apps/phone/src/desktop-permissions.test.ts` |

## Tests

- Automated: yes.
  - `apps/phone/src/settings-rows.test.ts` (9 tests) reads the CSS and the settings source. Before the change, 6 of the 9 failed; the other 3 are guards (names, hints, sheet width) that already held.
  - `apps/phone/src/desktop-permissions.test.ts` (20 tests) covers the notification states, the saved flags (including storage that throws), the notification options, the taps on the sheet (with a stand-in for `#sheet`), and the boot.js wiring.
- Browser checks, on `http://localhost:8787/` in the built-in browser, by measuring the page:
  - Settings sheet at 360 × 740, 740 × 360, 340 × 700 and 1100 × 800.
  - Permissions sheet at 360 × 740, 740 × 360 and 1100 × 800, with a tap on Keep awake that removes the tick, saves "off", and restores it.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Focused run: `pnpm exec vitest run apps/phone/src/settings-rows.test.ts apps/phone/src/desktop-permissions.test.ts`

## Decisions

- **Hints are hidden under 360 px (row 7).** This threshold was in the approved plan. Below it, names keep the row and the hints are not shown. Trade-off: a 340 px phone shows names only.
- **The new layout is scoped to a `setRow` class (row 7).** The approval, theme and send-mode sheets keep their stacked rows. Their hints carry inline styles, which the settings rules would not reach cleanly.
- **The Permissions rows reuse the settings layout (row 8).** Each row has `setRow`, so the landscape and portrait rules apply without a second set.
- **Sounds means `silent` (row 8).** The plan left the meaning open. Turn-finished notifications are sent with `silent: true` when Sounds is off. How far the platform honours it is unchecked.
- **`desktop-permissions.js` takes `openSheet` and `closeSheet` as arguments (row 8).** `shell.js` reads `localStorage` and `document` when it loads, so importing it would stop the module from loading in the node tests.

## Manual checks (🔲, need the desktop app or a device)

- 🔲 Desktop app (Tauri, WebView2): Settings → Permissions shows three rows, and Keep awake and Sounds toggle.
- 🔲 Desktop app with Sounds off: a finished turn's notification makes no chime on Windows.
- 🔲 Android app: the Permissions row still opens onboarding.

## Open items

- **"Blocked for this app"** does not say where to unblock it. Check the wording on Windows, and add the settings path if the desktop app has a stable one.
- **Sounds** may not silence every platform's chime. If a platform ignores `silent`, the row should say so.
- **`docs/features/settings.md`** is the child-repo exemplar with `examples/` paths. It is unchanged; this document covers the phone's settings sheet.

## Scope notes

- Row 7 named `settings-sheet.js` and `remote-a.css`. Both changed.
- Row 8 named `desktop-permissions.js` (new) and `boot.js` (wiring only). In `boot.js` the row adds the `openSheet` import and the `desktop-permissions.js` import, the desktop branch of `onPermissions`, and the `notificationOptions` call in `notifyShade`. Row 9 added the Keep awake callback to the same branch.
- New test files: `apps/phone/src/settings-rows.test.ts`, `apps/phone/src/desktop-permissions.test.ts`.
