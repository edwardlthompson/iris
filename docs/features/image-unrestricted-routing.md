# Image routing: Safe and Unrestricted, with no content censor in Iris

Status: shipped with the no-censor change (CHANGELOG, Unreleased). Test-first: the tests named under "Tests" were
written and run red before the code changed (`packages/router`, `packages/pool/src/image`, `packages/host`,
`apps/phone`).

## Policy

Iris does not moderate content. The models decide what they make, and Iris reports their answer. Two blocks remain,
the legal floor, and they hold in every mode before any engine is called:

- sexual content involving a minor;
- sexual images of a named, real, identifiable person.

Everything else is left to the model: deceptive or political images, public figures, adult wording and ordinary
prompts. The mode is the user's Unrestricted switch and nothing else; the prompt never changes it.

## Acceptance criteria

- ✅ Unrestricted off: every picture is made in Safe mode, on engines that list Safe. A refusal from a Safe model is its
  answer and is final. No other engine is asked.
- ✅ Unrestricted on: every picture is made in Unrestricted mode, whatever the prompt says. Uncensored cloud engines
  (marked by the user, listing Unrestricted) are tried first, in ranked order. Then the local model, which is the
  fallback when they refuse or fail.
- ✅ A named engine is tried first in its mode. In Unrestricted mode a named engine is tried even when it lists only
  Safe, because the model decides what it makes. If it refuses, the local model makes the picture.
- ✅ A named engine is still refused in Safe mode when it makes only Unrestricted pictures.
- ✅ The two floors (`checkImagePrompt`) stop a prompt before any engine runs, in every mode, including recipes.
- ✅ Venice images: `safe_mode` is true for Safe jobs, so Venice blurs what its model flags, and false for Unrestricted
  jobs. Venice's content-violation flag, its blurred-image
  flag, and an HTTP 422 "Content policy violation" are the model's refusal, carried with the model's own words.
- ✅ A technical failure (quota, timeout, bad size) is not a refusal: it moves to the next engine in both modes.
- ✅ The phone shows a picture only after the user taps it: each is blurred until then, opened on the paired phone, and
  never saved to the device gallery (see `private-media.md`). The picker lists every engine and model in both modes.
- ✅ The Civitai model search includes NSFW models unless the caller asks for SFW only.

## Engine order by mode

| Mode | Engines tried, in order | A refusal | A technical failure |
|---|---|---|---|
| Safe (switch off) | Safe engines, ranked (Auto), or the named engine | Final: the model's words are the answer | Next engine |
| Unrestricted, Auto | Uncensored cloud engines, ranked; then every local engine | Next engine | Next engine |
| Unrestricted, named engine | The named engine; then every local engine | Next engine (the local model answers) | Next engine |
| Recipe step | Its engine, then the local engines that do the same op (Unrestricted only) | Safe: ends the recipe. Unrestricted: next engine | Next engine |
| Typography picture | Its text engine, if the mode allows it; otherwise the order above | As above | As above |

## Smoke scenario

1. _Given_ Unrestricted is on and the engine is Auto
2. _When_ a user asks for an ordinary prompt and then an adult prompt
3. _Then_ both are made in Unrestricted mode. An uncensored cloud engine is asked first. If it refuses or fails, the
   local model makes the picture.

4. _Given_ Unrestricted is off
5. _When_ the Safe engine refuses a prompt
6. _Then_ the phone shows the model's refusal. No other engine is asked.

## Container map

| Layer | Path |
|---|---|
| Router gate, floors and mode | `packages/router/src/image-gate.ts` |
| Pool refusal type and engines | `packages/pool/src/image/refusal.ts`, `registry.ts`, `venice-images.ts`, `http.ts`, `hosted-engines.ts`, `fake-engine.ts` |
| Host runner, recipes, service, Civitai search | `packages/host/src/image-runner.ts`, `image-pipeline.ts`, `image-service.ts`, `image-studio-pro.ts` |
| Phone gallery and picker | `apps/phone/www/images-tab.js`, `images-tab-model.js`, `images-gallery-menu.js`, `media-seal.js`, `css/images-tab.css` |
| Feature doc | `docs/features/image-unrestricted-routing.md` |

## Tests

Automated: yes

- Router: `packages/router/src/image-gate.test.ts`. The two floors, `engineAllowsMode`, `gateEngines`, `resolveImageMode`.
- Pool: `packages/pool/src/image/venice-images.test.ts` (safe_mode true in Safe, false in Unrestricted; refusal from the header and from HTTP 422; a
  503 is not a refusal; quality). `packages/pool/src/image/registry.test.ts` (failover, abort, `stopOnRefusal`).
- Host: `packages/host/src/image-runner.test.ts` (order, refusal fallback, named engine, floors, Safe refusal final).
  `packages/host/src/image-pipeline.test.ts` (recipes). `packages/host/src/image-no-censor.test.ts` (the switch decides
  the mode; a Safe refusal reaches the phone; the typography preference). `packages/host/src/civitai-search.test.ts`
  (NSFW included by default).
- Phone: `apps/phone/src/images-tab-model.test.ts` (no blur code; the picker lists everything).
  `apps/phone/src/images-gallery-menu.test.ts` (no save, Remove BG or Export SVG for a picture), and
  `apps/phone/src/images-sealed.test.ts` (a sealed picture opens only on a tap).

## Fallback validation

- Automated tests exist. Commands, from the repo root:
  - `node node_modules/vitest/vitest.mjs run packages/router packages/pool/src/image packages/host/src/image-runner.test.ts packages/host/src/image-pipeline.test.ts packages/host/src/image-no-censor.test.ts packages/host/src/civitai-search.test.ts apps/phone/src/images-tab-model.test.ts apps/phone/src/images-gallery-menu.test.ts`
  - `node scripts/typecheck.mjs`

## What the Unrestricted models are (Venice Models API, read 2026-12-13)

Venice publishes a `description` and an `uncensored` flag per model. It does not publish a per-model list of what
each model refuses.

| Model (app id) | Venice `uncensored` | Venice description (short) | Notes |
|---|---|---|---|
| Lustify v8 (`lustify-v8`) | true | Adult-oriented photorealistic SDXL checkpoint | `most_uncensored` trait |
| Lustify v7 (`lustify-v7`) | true | Unrestricted, adult-oriented photorealistic | `most_uncensored` trait |
| Chroma (`chroma`) | true | Photorealistic FLUX.1-schnell community model | 7,500-char prompts |
| Anime WAI (`wai-Illustrious`) | true | Anime illustration, including adult content | 1,500-char prompts |

Also flagged `uncensored: true` by Venice but filed as restricted in the app ladder:
`qwen-image-3-pro` and `seedream-v5-5`. Not changed here.

## Rules that apply to every model

- Iris sends `safe_mode: true` to Venice for Safe jobs and `safe_mode: false` for Unrestricted jobs. Iris itself does not
  blur, filter or relabel a picture; in Safe mode Venice blurs what its model flags.
- The provider can still reject a prompt with HTTP 422 "Content policy violation" (retryable: false, charged on
  post-generation moderation). That rejection, and Venice's own content-violation or blurred flags, are the model's
  refusal. They are reported with the model's own words.
- Venice's public pages say illegal content and harm to children stay blocked in every mode, and that third-party
  models hosted on the platform can refuse on their own. Iris adds nothing on top of that except the two floors.

## Known gaps and open questions for the owner

- The two floors stay in every mode and are the only Iris blocks. Removing them would let Iris make sexual images of
  minors or of real people on request. That is a legal line, so it is not removed here.
- Non-sexual images of named real people (for example a fake news photo) are no longer blocked by Iris. The model
  decides. Flagged for a decision.
- Pictures are sealed to each paired phone in the host's image store (`packages/host/src/image-store.ts`). That is
  privacy, not moderation, so it is kept. The phone no longer saves them to the device gallery (see `private-media.md`).
- The Media tab has a Video mode in the phone UI, but no video operation exists in the protocol or the image service.
  Video is not traced by this change.
- Free-tier access to Unrestricted generation is reported inconsistently (Venice's blog vs. an independent review in
  2026). Check Venice's terms before relying on it.
