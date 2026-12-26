# Feature: openui-integration

Opt-in OpenUI Lang 1.0 rendering island inside Iris with vendored offline assets (`@openuidev/browser-bundle@0.2.4`, MIT), an eight-component library generated against `@openuidev/lang-core@1.4.2`, mandatory markdown fallback, safe action dispatch to existing host routes, and one-release coexistence with `create_document` HTML.

## Acceptance criteria

- ✅ Vendored `@openuidev/browser-bundle@0.2.4` (MIT) into `apps/phone/www/vendor/openui/` with `SHA256SUMS.txt` and `LICENSE`; cached in `sw.js` (`iris-shell-v342`, `UI_VERSION = 342`) with zero external CDN requests (`S87-17`).
- 🔲 Eight-component library (`Card`, `Text`, `Table`, `BarChart`, `TaskList`, `Button`, `Form`, `CodeBlock`) + shipped prompt generated via `@openuidev/lang-core` with drift test (`S87-18`).
- 🔲 `openui-island.js` progressive mount/chunk/swap/dispose lifecycle with mandatory markdown fallback and visible parse-error notice (`S87-19`).
- 🔲 `openui-actions.js` maps the six verbs to existing routes with identical refusals (`S87-20`).
- 🔲 `create_document` HTML routes through the island while keeping the HTML file format for one release (`S87-21`).
- 🔲 Final specs, README, CHANGELOG, and version bump (`S87-22`).
- Named primary CTA: render/fallback notice & action buttons inside cards.
- Empty state: falls back seamlessly to markdown when no `ui` tree is present.
- Error / loading: parse error renders the markdown plus a visible notice.
- Offline/error behavior: both bundle script and stylesheet precached in `sw.js`; boots with network blocked.
- Accessibility: semantic markup and button labels in island/fallback notice.
- i18n: English copy matching phone shell.

## Bundle measurements (`@openuidev/browser-bundle@0.2.4`, MIT)

- `openui-bundle.min.js`: `3,235,484` bytes (`dc8e5b21473ed0666df7b94b0f6e8d3e227c57a3b48eaf356af610771bc626d2`)
- `openui-styles.css`: `396,606` bytes (`cf8b366371332394ca5975748eba94cf7b8281565aba2e62ba27106055aeeb1c`)
- Total vendored payload: `3,632,090` bytes (~3.46 MiB raw); cold-start measurement on physical device tracked in `S87-A3`.
- Local `node:test`/Vitest cold-start check: `index.html` makes zero external CDN calls and `sw.js` precaches both files.

## Open items

- 🔲 S87-18: `packages/host/src/openui/library.ts` + `prompt.ts`
- 🔲 S87-19: `apps/phone/www/openui-island.js`
- 🔲 S87-20: `apps/phone/www/openui-actions.js`
- 🔲 S87-21: route `create_document` html through island
- 🔲 S87-22: final docs, README, CHANGELOG, version bump
- 🔲 S87-A3: ADB OpenUI cold start with no network
- 🔲 S87-H1: Owner decision on vendored bundle size/licence (default in force: vendored MIT)

## Smoke scenario

1. _Given_ Iris phone shell is installed with network offline
2. _When_ a bot with OpenUI enabled emits a `ui` tree plus markdown
3. _Then_ the island mounts from local `vendor/openui/` or falls back cleanly to markdown with a visible notice.

## Container map

| Layer | Path |
|---|---|
| Vendor | `apps/phone/www/vendor/openui/` |
| Library & prompt | `packages/host/src/openui/library.ts`, `packages/host/src/openui/prompt.ts` |
| View & actions | `apps/phone/www/openui-island.js`, `apps/phone/www/openui-actions.js` |
| Tests | `apps/phone/src/openui-*.test.ts`, `packages/host/src/openui/*.test.ts` |
| Wiring | `sw.js`, `app-version.js` |

## Tests

- Automated: yes — `openui-vendor.test.ts` (plus `S87-18`..`S87-21` tests).
- Coverage: SHA-256 integrity, SW precache, schema drift, streaming/fallback lifecycle, action dispatch, and document path.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `pnpm typecheck && pnpm --filter @iris/host test && pnpm --filter @iris/phone test`

## Definition of Done

Every `S87-17`..`S87-22` row passes its tests and commits cleanly on `sprint/89-openui`.

## Notes

- Default per section 6: `ui` sits beside HTML document format for one release; island is opt-in per bot.
