# Feature: composer-run-card

Sprint 22, rows 5–6 in `BUILD_PLAN.md`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Why

The composer and the run card were laid out for a wide screen, and three things broke at phone width:

- The text box and the Send row sat 36 px apart. That gap was a 20 px line reserved for dictation, plus two 8 px row gaps. The reserved line stopped the box from jumping when dictation started, so it could not simply be removed.
- In portrait, a long title on the run card pushed Stop out of the card. `.runTitle` had `flex: none`, and the card clips with `overflow: hidden`. Stop was also 29 px tall, below the 44 px touch target the UX guidelines require.
- An edit in the Live view ran off the column. `.as-edit` set its header and body side by side, and the file path was `nowrap` with an ellipsis, which hid the end of a long path.

## Acceptance criteria

- ✅ Row 5: no gap between the text box and the Send row (`apps/phone/www/css/remote-a.css`, `.row.composer { gap: 0 }`). Measured 0 px at 360 × 740, 390 and 412 px wide, 740 × 360 and 1100 × 800.
- ✅ Row 5: the dictation note floats above the composer (`apps/phone/www/css/remote-b.css`, `#dictateNote`: `position: absolute`, `bottom: 100%`, `pointer-events: none`), so it reserves no line. When empty it takes no space (`#dictateNote:empty { display: none }`).
- ✅ Row 6: with a long run title or count, the text ends in an ellipsis and Stop stays inside the card. Measured at 360 × 740 (card 340 px, Stop 51 px wide, inside the card), 740 × 360 (card 720 px) and 1100 × 800 (card 1080 px).
- ✅ Row 6: Stop is a 44 px touch target (`.runStop { min-height: 44px }`). It was 29 px tall before the fix and is 44 px now, at desktop width and at 360 px.
- ✅ Row 6: a tool command, an edit line, a result and an edit's file path wrap inside the feed at 360 px, and the page has no horizontal scroll.
- ✅ Row 6: an edit's header and body stack (`.as-edit { flex-direction: column }`), so the body takes the column's full width.
- 🔲 Accessibility: Stop is a text button at 44 px. Check the focus ring and the reading order with a screen reader on a device.
- i18n: N/A. The composer and the run card use the labels already in the code.

## Smoke scenario

1. _Given_ the phone app is open at 360 px wide, with a run in progress
2. _When_ the run card shows a long title, and the Live view shows a tool command, an edit and a result
3. _Then_ the long text ends in an ellipsis, Stop is whole and at least 44 px tall, the text box touches the actions row, and every line wraps inside the column with no horizontal scroll

## Container map

| Layer | Path |
|-------|------|
| View (composer, run card) | `apps/phone/www/css/remote-a.css`: `footer`, `.row.composer`, `.runTitle`, `.runStop` |
| View (dictation note, Live edits) | `apps/phone/www/css/remote-b.css`: `#dictateNote`, `.as-edit`, `.as-edit .as-file`, `.as-body .ln span` |
| Markup (unchanged) | `apps/phone/www/chat-ui.js` (`renderRunCard`, Stop is the last child of `.runHead`), `apps/phone/www/voice-ui.js` (inserts `#dictateNote`), `apps/phone/www/agent-stream.js` (the tool and edit items) |
| Tests | `apps/phone/src/composer-run-card.test.ts` |

## Tests

- Automated: yes, `apps/phone/src/composer-run-card.test.ts` (10 tests). It reads `css/remote-a.css` and `css/remote-b.css` and checks the declarations of each rule as written. It cannot see layout, so the sizes below come from the browser checks.
- Browser checks, on `http://localhost:8787/` in the built-in browser:
  - Composer: 0 px between the text box and the actions row at 360 × 740, 390 and 412 px wide, 740 × 360 and 1100 × 800.
  - Run card: Stop inside the card at 360 × 740, 740 × 360 and 1100 × 800. A long run count ends in an ellipsis at 360 px ("1 termi…" in a live run), and Stop stays whole.
  - Stop's touch target: 51 × 29 before the fix, 51 × 44 after it, at desktop width and at 360 px.
  - Live view at 360 × 740, in the Dual pane, with one tool command, one edit and one result added: the tool target is 169 px wide and 181 px tall, the edit's file is 154 px wide and 100 px tall, the edit line is 305 px wide and 83 px tall, and the result is 273 px wide and 73 px tall. None overflows the feed, and the page has no horizontal scroll.
- Coverage: the Stop test failed before the fix (9 passed, 1 failed) and passes after it (10 passed).

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Focused run: `pnpm exec vitest run apps/phone/src/composer-run-card.test.ts`

## Decisions

- **The dictation note floats (row 5).** The options were (a) keep the reserved line, which keeps the 36 px gap, or (b) drop the line, which lets the box jump when dictation starts. Chosen: (c) the note floats above the footer, out of the flow, as one line with an ellipsis, and disappears when empty. Trade-off: while dictating, the note covers the chat just above the composer.
- **Stop never shrinks; the title does (row 6).** `.runTitle` is `flex: 0 1 auto` with `min-width: 0` and an ellipsis. `.runStop` is `flex: none` with `min-height: 44px`.
- **An edit stacks, and its file path wraps (row 6).** `.as-edit` is a column, so the body takes the full width. The path uses `overflow-wrap: anywhere` in place of `nowrap`, which hid its end.
- **The path stays in the header (row 6).** A long path takes a narrow column beside the verb and the stat (154 px at 360 px), so it wraps over several lines. This keeps the change small. A full-width path line would read better (Open items).

## Manual checks (🔲, need a device)

- 🔲 Dictation on a device: the composer box does not move when the note appears, and the note's one visible line shows the newest words. The ellipsis is on the right.
- 🔲 The composer and the run card in the Android app and the desktop app. Both need a rebuild and install, which this sprint did not do.

## Open items

- **The file path in an edit header** takes a narrow column beside the verb and the stat (154 px at 360 px, 100 px tall). A full-width path line would read better. Not changed.
- **The dictation note** is cut with an ellipsis on the right. If the newest words matter most, the note should show the end of the text. Check on a device first.

## Scope notes

Row 5 named `remote-a.css`. The note's rules are in `remote-b.css` (`#dictateNote`), beside the rest of the note's style. `voice-ui.js` is unchanged.

Row 6 named `remote-a.css`, `remote-b.css` and `chat-ui.js`. `chat-ui.js` is unchanged: Stop was already the last child of `.runHead`, and the fix is in the CSS. The edit rules are in `remote-b.css`.

New test file: `apps/phone/src/composer-run-card.test.ts`.
