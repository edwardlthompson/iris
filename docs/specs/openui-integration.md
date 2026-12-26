# Spec: OpenUI Integration (`S87-17`–`S87-21`)

## Scope
Vendored, offline-first OpenUI Lang 1.0 rendering island (`@openuidev/browser-bundle@0.2.4`, MIT) paired with a shipped eight-component prompt generated from `@openuidev/lang-core@1.4.2` (MIT).

## Vendored Assets (`apps/phone/www/vendor/openui/`)
- `openui-bundle.min.js`: `3,235,484` bytes (`dc8e5b21473ed0666df7b94b0f6e8d3e227c57a3b48eaf356af610771bc626d2`)
- `openui-styles.css`: `396,606` bytes (`cf8b366371332394ca5975748eba94cf7b8281565aba2e62ba27106055aeeb1c`)
- Both files are precached in `apps/phone/www/sw.js` (`iris-shell-v342`, `UI_VERSION = 342`). Zero external CDN requests.

## Eight-Component Library
Strictly `Card`, `Text`, `Table`, `BarChart`, `TaskList`, `Button`, `Form`, `CodeBlock`. Any ninth component is refused by `library.ts`. Drift between `library.ts` and `prompt.ts` fails `openui-library.test.ts`.

## Lifecycle & Fallback
- `openui-island.js` handles progressive streaming (`push` / `settle` / `dispose`).
- Companion markdown is mandatory; malformed trees render the markdown plus a visible `[data-openui-notice]`.
- `dispose()` unmounts any React root and clears container DOM.

## Action Dispatch
`openui-actions.js` maps six verbs (`approve`, `deny`, `run_routine`, `save_ledger`, `raise_cap`, `open_thread`) to existing WebSocket routes with identical refusals (e.g., PM cannot activate a ledger row directly; cap must be positive USD).

## Document Coexistence
`document-adapter.ts` converts `create_document` HTML payloads into OpenUI `Card` trees + companion markdown while keeping `keepHtmlFile: true` for one release.
