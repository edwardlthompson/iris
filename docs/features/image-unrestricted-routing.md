# Image routing: Safe vs Unrestricted engines

Status: shipped with the Auto content-mode change. Test-first: `packages/router/src/image-gate.test.ts`
(`isAdultPrompt`, `resolveImageMode`) and `packages/host/src/image-service.test.ts`.

## What Auto does now

- Unrestricted off: every picture is Safe. Unchanged.
- Unrestricted on, engine = Auto: an adult prompt (`isAdultPrompt`) is made in Unrestricted mode, so it goes to an
  Unrestricted Venice engine or a local checkpoint. An ordinary prompt is made in Safe mode, so the best Safe engine
  (restricted Venice models, Safe local) renders it.
- Unrestricted on, a named engine: Unrestricted mode, as before.
- Minors and real, identifiable people stay hard-blocked in every mode (`checkImagePrompt`).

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
`qwen-image-3-pro` and `seedream-v5-5`. Not changed here; see Open questions.

## Rules that apply to every model

From Venice's image-generation guide (docs.venice.ai/guides/media/image-generation):

- `safe_mode: false` only stops adult output from being blurred. It does not switch off provider policy.
- The provider can still reject a prompt with HTTP 422 "Content policy violation" (retryable: false, charged on
  post-generation moderation). Restricted engines refuse some prompts this way.
- Venice's public pages say illegal content and harm to children stay blocked in every mode, and that
  third-party models hosted on the platform can refuse on their own.

## Open questions

- A post-refusal retry (Safe refuses, then Unrestricted renders) is not implemented. The runner has no reliable
  refusal kind, so routing is by prompt content only.
- Free-tier access to Unrestricted generation is reported inconsistently (Venice's blog vs. an independent review in
  2026). Check Venice's terms before relying on it.
