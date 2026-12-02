# Frontier ladder view

Sprint 28, row 35. A full-screen chart of the 75 model cards from `docs/model-ladder.html`, opened from Settings. Score runs up the side, and cost per task runs across the bottom on a log scale. Each dot is a model, and the frontier is marked ◆. A dot is dimmed when its vendor has no connected leg on this PC.

## Acceptance criteria

- ✅ The 75 cards match the ladder page: bands (Max 22, Performance 10, Balanced 13, Savings 30), the frontier (16), and the vendors (Anthropic 35, OpenAI 15, Other 16, Google 5, Grok 4). Test: `apps/phone/src/ladder-model.test.ts`
- ✅ Each card's place on the chart is the page's `left` and `top` value. Test: "keeps the first card and its place exactly as the page has them"
- ✅ A card whose vendor has no connected leg is dimmed and says "not routed"; a served vendor's card says "ready now". Tests: "counts a vendor as served only while its leg is connected", "dims a row whose vendor is not served, and leaves a served vendor's rows lit"
- ✅ The Names switch shows the labels. With it off, only dots show, and a tap on a dot shows its details. Checked by screenshot at 360×740, 740×360 and 1100×800 in the built-in browser, against the local phone server
- ✅ Android Back closes the overlay first, and with it closed the back handler answers as before. Checked by calling the back handler in the built-in browser: the first call closed the overlay and returned true; the second returned false
- ✅ The overlay opens from a Settings row, and the Settings sheet closes first
- 🔲 On a phone: the overlay as the installed APK draws it. This waits for the APK install at the end of Sprint 28

## Smoke scenario

1. _Given_ the phone is connected and Settings is open
2. _When_ the owner taps Model ladder
3. _Then_ the chart opens with 75 dots; the header shows Names and Close, and the legend shows the four bands and the frontier mark
4. _When_ a dot is tapped
5. _Then_ its details appear, with Route set to "ready now" or "not routed"
6. _When_ Names is switched on
7. _Then_ the labels appear on the dots
8. _When_ Android Back is pressed
9. _Then_ the chart closes, and the sheet or the app behaves as before

## Container map

| Layer | Path |
|-------|------|
| Cards, order, bands, route state and detail text (pure) | `apps/phone/www/ladder-model.js` |
| The 75 cards, from `docs/model-ladder.html` | `apps/phone/www/ladder-data.js` |
| The overlay: header, Names switch, chart, detail panel, Back | `apps/phone/www/ladder-view.js` |
| The Settings row and its handler | `apps/phone/www/settings-sheet.js` (`onLadder`) |
| Wiring: `createLadder` and the `onLadder` callback | `apps/phone/www/boot.js` |
| Cache: three modules and the v107 pin | `apps/phone/www/sw.js`, `apps/phone/src/sw-assets.test.ts` |

## Tests

- Automated: yes. `pnpm exec vitest run apps/phone/src/ladder-model.test.ts apps/phone/src/sw-assets.test.ts`
- Layout: screenshots at 360×740, 740×360 and 1100×800 in the built-in browser, against the local phone server (`scripts/serve-phone.mjs`, port 8787). The landscape check found the chart squeezed to a strip; the chart now has a minimum height and the detail panel scrolls.
- Not unit-tested: `ladder-view.js` is DOM code. It is checked by the screenshots and the Back check above.

## Fallback validation

- Tests: the command above, then `pnpm typecheck` and `pnpm lint`
- Repo gate: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`

## Decisions

- **Route state is per vendor, from the leg list.** Anthropic is ready while the Claude leg is connected, and Grok while the Grok leg is connected. Models are not checked one by one.
- **The Venice pool is not mapped.** The phone does not read the pool's model list, so GPT, Gemini, DeepSeek, GLM and Muse rows stay dimmed, even when the pool serves them. This is the main gap; see the open items.
- **Quota is not checked in this view.** The plan said "leg ready and quota left"; this view uses ready only.
- **Names are off by default.** With 75 labels, they overlap in the middle of the chart. A tap on a dot gives its full name.
- **Back closes the overlay before anything else.** The overlay wraps `window.irisBack`, so the sheet and the app keep their own Back behaviour once it is closed.

## Open items

- To dim the right rows for the pool, the host must send the pool's vendor list. Until then GPT, Gemini, DeepSeek, GLM and Muse rows stay dimmed.
- The overlay has not been seen on a phone. That waits for the APK install.
- With Names on, labels overlap. A tap on a dot shows the name.
