# Feature: live-view-full-output

Sprint 22, rows 1–4 in `BUILD_PLAN.md`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Why

The Live view cut what the agent did. The phone dropped items past 600, kept 8 lines of each result, and the host cut each edit at 80 lines, each result at 40 lines of 160 characters, each command or path at 200 characters, and each reply from a leg that does not stream at 4,000 characters. A long run lost its start, and its edits said "… N more lines not shown". You asked for the full output, so none of these cuts stays on the path the Live view reads.

## Acceptance criteria

- ✅ Every item of a run stays in the Live view. The phone no longer drops items past 600 (`apps/phone/www/agent-stream.js`).
- ✅ An edit shows every line it removed and added. The host no longer cuts an edit at 80 lines, and the phone no longer shows "… N more lines not shown" (`packages/adapter-claude/src/agent-events.ts`). The `more` field is gone from the edit event.
- ✅ A tool result shows every line, each line whole. The host no longer keeps 40 lines of 160 characters, and the phone no longer keeps 8 lines.
- ✅ A command, a path, a search pattern or a tool title shows whole. The 200-character cut is gone (`agent-events.ts`, `packages/host/src/cli-leg-events.ts`).
- ✅ The reply of a leg that does not stream its text is kept whole. The 4,000-character cut is gone (`packages/host/src/leg-reply.ts`, used by `packages/host/src/control.ts`).
- ✅ An edit body has no height cap of its own. Its 40 vh nested scroll is gone (`apps/phone/www/css/remote-b.css`).
- ✅ The browser skips drawing items that are off screen (`content-visibility: auto` on `.as`), so a long run does not pay for items the reader cannot see.
- ✅ Row 2: the category filter. A sliders button in the Live view's head opens a panel with five checkboxes (Thinking, Actions, Code changes, Prompts and summaries, Others), plus Select all and Select none. Each name takes the colour of its items. The choice is saved on this device. With every category off, the Live view says "Every kind of item is hidden. Open Filter to show more." (`apps/phone/www/live-filter.js`, `live-edit-ui.js`, `css/remote-b.css`).
- ✅ Row 3: steady typing at 34 characters a second, with no catch-up speed-up. The caret shows only while a turn is running and the host reports it busy, and is removed from the page when the turn ends. A "Show all" pill appears while text is still queued, and tapping it shows the rest at once. The header reads Finishing while typed text is still catching up after the turn, and Settled once it has caught up (`apps/phone/www/stream-reveal.js`, `agent-stream.js`, `live-edit-ui.js`, `css/remote-b.css`).
- ✅ Row 4: a reader scrolled up is not moved by a long update, and a reader at the end keeps following new text (`apps/phone/www/follow-scroll.js`, new: `isFollowing` and `paintKeepingPlace`, an 80 px slack).
- 🔲 Accessibility: the filter button, its checkboxes and the "Show all" pill are real controls with labels. The filter part is ✅: native checkboxes inside labels, a labelled group, `aria-expanded` and `aria-controls` on the button, 44 px targets and visible focus rings.
- i18n: N/A. The Live view has no string catalogue yet; new strings follow the labels already in `live-edit-ui.js`.

## Smoke scenario

1. _Given_ a paired phone with the Live view on, and a Claude Code run that writes a 5,000-line file
2. _When_ the run finishes
3. _Then_ the Live view shows the whole file as one edit, every result line is there, and nothing reads "more lines not shown"

## Container map

| Layer | Path |
|-------|------|
| Logic (host, Claude) | `packages/adapter-claude/src/agent-events.ts` (edit lines, result lines, targets) |
| Logic (host, legs) | `packages/host/src/cli-leg-events.ts` (tool titles), `packages/host/src/leg-reply.ts` (reply step) |
| Logic (phone) | `apps/phone/www/agent-stream.js` (items, rendering, filter, caret, reveal queue), `apps/phone/www/stream-reveal.js` (typing pace), `apps/phone/www/live-filter.js` (categories), `apps/phone/www/follow-scroll.js` (row 4, new) |
| View (phone) | `apps/phone/www/live-edit-ui.js`, `apps/phone/www/css/remote-b.css` (`.as`, `.as-body`, `.as-caret`, the filter and the Show all pill) |
| Wiring (host) | `packages/host/src/control.ts` (the reply step only) |
| Tests | the files named under Tests |

## Tests

- Automated: yes
  - Host: `packages/adapter-claude/src/agent-events.test.ts`, `packages/host/src/cli-leg-events.test.ts`, `packages/host/src/leg-reply.test.ts`.
  - Phone: `apps/phone/src/agent-stream.test.ts` (items, the filter, the caret, Show all, a hidden thought not holding back a shown one), `apps/phone/src/stream-reveal.test.ts` (the steady pace, no catch-up, the stalled-frame cap), `apps/phone/src/live-filter.test.ts` (categories), `apps/phone/src/live-view-no-caps.test.ts` (the stylesheet: no height cap, content-visibility, a fade only on arrival, the 44 px Show all pill), `apps/phone/src/follow-scroll.test.ts` (row 4: the 80 px slack either side of the end; a scrolled-up reader kept in place through a 5,000-line update; an end-reader followed).
- Browser checks, on `http://localhost:8787/` in the built-in browser:
  - Row 2 at desktop width: Thinking off removes every thinking item; Actions off removes tool and result items; Select none shows the empty line; Select all restores; the choice survives a reload; `.as.fresh` stays at 0 across repaints, so the fade does not replay.
  - Row 2 at 360 × 740: no horizontal scroll; every filter row and both select buttons are 44 px or taller; the panel is 360 px wide.
  - Row 3 on the same page, driving the module's own functions: a simulated turn shows one caret and the pill "Typing the rest · Show all" while the host is busy; after the end, the caret is gone and the pill reads "Finishing · Show all"; with no click, the queue drains and both go, and the header reads Settled; Show all shows all 304 characters of a queued reply at once; the pill is 44 px tall and sits inside a 360 px viewport.
  - Row 4 on the same page: a reader at the top stays at scroll position 0 through a 5,000-line edit; a reader at the end stays at the end (1 px from it after a new result, measured in the Dual pane at 360 × 740).
- Coverage: each cap has a test that failed before its change and passes after it. The layout claims for rows 5–6 are measured in the built-in browser at 360×740, 740×360 and 1100×800 (see `docs/features/composer-run-card.md`).

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Full suite: `pnpm test`, `pnpm lint`, `pnpm typecheck`

## Decisions

- **Caps removed on the path the Live view reads** (row 1): the phone's item and result caps, the host's edit, result, target and reply caps. A cap that only trims text the Live view draws is a cap the reader sees, so each one went.
- **The `more` field is removed from the edit event** (host and phone). Nothing sets it any more, and a phone that still reads it gets 0.
- **Kept on purpose (row 1), a departure from the row's words "host feed caps":**
  - `packages/host/src/live-feed-events.ts` (`FEED_KEEP` 400, `FEED_LINES_PER_EVENT` 120, `FEED_INITIAL` 60) and `packages/host/src/live-edit.ts` (800 lines of a new file, 120,000 and 150,000 characters of a diff, a 2 MB exec buffer). They feed the file-change blocks. `apps/phone/www/boot.js` passes a `live_edit` message to `renderLiveEditPane`, which draws only the chrome and the agent stream; `buildEventBlock` (`live-feed-blocks.js`) has no caller outside its own module. Removing these caps would make each `live_edit` answer grow with the whole session, because the phone asks from id 0 every time (see Open items).
  - `packages/host/src/control.ts` `LIVE_STREAM_MAX` (200) limits the `ops` list, which no phone code reads.
- **Kept, pending your answer:** the replay of recent prompts when a device joins. `packages/host/src/stream-history.ts` keeps 2 prompts (`KEEP_TURNS`), and the phone asks for 2 (`apps/phone/www/boot.js`, `stream_history`). The running prompt is replayed whole. Older prompts need paging, which needs a control in the Live view.
- **Row 2 categories:** Thinking is `thought` with part `thinking`. Actions is `tool` and `result`. Code changes is `edit`. Prompts and summaries is `prompt`, `thought` with part `text`, and `end`. Others is `start`, `note`, and any kind not listed. Tool items take the Actions grey (`#9aa7b8`), so the names and the items use one colour.
- **Row 2 choice:** stored under `iris.liveFilter` as a list of category keys, read on first use. If storage is blocked, everything is shown. It is a per-viewer convenience only.
- **Row 2 fade:** the painter adds `.as.fresh` to an item only when it inserts it, so a repaint or a filter change does not replay the fade (`live-view-no-caps.test.ts` checks that `.as` has no animation).
- **Row 3 pace:** 34 characters a second, the same however much text is waiting. The 220 ms pause after each line stays, because the row asks for line by line.
- **Row 3 queue and buffer:** the buffer is each thought's unseen text, and the queue is the thoughts waiting behind the one being typed. The plan's "about 3 characters ahead" lead is not built: holding back the newest characters would stall at the end of every burst, so the reveal types whatever has arrived and waits only when nothing has.
- **Row 3 caret:** on only while the stream has an open turn and the host's busy flag agrees (`setHostBusy`, from each Live view update). When either ends, the caret is removed from the page (the thought is drawn again without it), not hidden.
- **Row 3 hidden thoughts:** a thought the filter hides is completed at once instead of typing, so it cannot hold back a shown thought behind it. Before this, a hidden thought that was still typing delayed the visible ones (found while testing row 2).
- **Row 3 frame clamp:** each frame moves the typing at most 100 ms (`MAX_FRAME_MS`, unchanged), so a frame that stalls does not jump ahead. A throttled background tab therefore types slowly, which is intended.
- **Row 4 scroll guard:** the rule now lives in `follow-scroll.js` as two pure functions, `isFollowing` and `paintKeepingPlace`, so it can be tested without a DOM. The behaviour is the one already in place: a reader within 80 px of the end follows new text, and a reader further up stays where they are.

## Manual checks (🔲, need a device or the browser pane)

- 🔲 At 360 px, a 5,000-line run scrolls without a stall (plan decision: measure before paging).
- 🔲 Real-time pace on a phone: 34 characters a second, measured on the device. The built-in browser pane renders at about 1.5 frames a second when it is not focused, so the pace was checked by the unit tests, and the page was checked by driving it.
- 🔲 The same run on the tablet, over the Cloudflare tunnel or LAN, with the feed on.

## Open items

- **The phone never updates its last file-change id.** `apps/phone/www/live-edit-ui.js` sets `feed.lastId` to 0 and never changes it, so each `live_edit` request asks for the newest 60 file-change events again. Fix it with the removal of the file-change feed, or with a check on the payload size. This is also why the file-change caps stay (Decisions).
- **Replay depth** (above): 2 prompts. Paging older prompts is the next step if you want more.
- **Dual pane at phone width:** at 360 × 740 in the Dual pane, the Live feed is 22 px tall (`clientHeight` 22), so the stream is barely visible there. Not changed in Sprint 22; the phone-width layout of the Dual pane needs a rule.
- ✅ **Long command lines** used to overflow the 360 px column. Row 6 fixed it: a tool command, an edit line, a result and an edit's file path wrap inside the feed at 360 px, with no sideways scroll (measured; see `composer-run-card.md`).

## Scope notes

Row 1 named four files. The caps were in five more, so these changed too, in the same change:

- `packages/adapter-claude/src/agent-events.ts` and its test: the edit, result and target caps. This is where the Claude Code run's events are made.
- `packages/host/src/cli-leg-events.ts` and its test: the tool title cap, for Cursor and Antigravity.
- `packages/host/src/control.ts`: the reply cut, now a call to `legReplyEvent`.
- `packages/host/src/leg-reply.ts` (new) and its test.
- `apps/phone/www/css/remote-b.css`: the `.as-body` height cap, and the `.as-more` rule (removed).
- `apps/phone/src/live-view-no-caps.test.ts` (new): reads the stylesheet for the two rules.

Row 2 named three files. These changed too:

- `apps/phone/www/live-filter.js` (new) and `apps/phone/src/live-filter.test.ts` (new).
- `apps/phone/www/agent-stream.js`: the filter check (`isShown`), the visible items, the empty-state line (`emptyMessage`), and the fade class on insert.
- `apps/phone/www/sw.js`: `live-filter.js` added to the shell list; cache `iris-shell-v97`.
- `apps/phone/src/agent-stream.test.ts`: the filter tests. `apps/phone/src/live-view-no-caps.test.ts`: the fade-on-arrival test.

Row 3 named three files. These changed too:

- `apps/phone/www/live-edit-ui.js`: the host's busy flag is passed to the stream on each update; the Show all pill, the Finishing and Settled header, and the reveal loop's final redraw when the queue drains.
- `apps/phone/www/css/remote-b.css`: the foot and the Show all pill.
- `apps/phone/src/stream-reveal.test.ts` and `apps/phone/src/live-view-no-caps.test.ts`: the pace tests and the pill's touch target.

Row 4 named one file. These changed too:

- `apps/phone/www/follow-scroll.js` (new) and `apps/phone/src/follow-scroll.test.ts` (new).
- `apps/phone/www/live-edit-ui.js`: `paintFeed` now calls `paintKeepingPlace`.
- `apps/phone/www/sw.js`: `follow-scroll.js` added after `live-filter.js`; cache `iris-shell-v98` (from v97).
