# Spec: Images tab

Status: confirmed 2026-12-04 by board judgment; the seven open questions are answered in `docs/DECISIONS.md` (IMG-1 to IMG-7). It covers the eight Images rows in `BUILD_PLAN.md` and is longer than the usual 40-line `/shape` spec for that reason.

## Goal
One phone tab that makes images on any engine the user can reach (engines already running on their computer, and cloud engines in the pool), picks the engine from measured results, and keeps content rules and privacy in the routing layer.

## Trigger / users
A person on the phone opens Images, types a prompt and taps Generate. The host on their computer does the work: it picks an engine, rewrites the prompt for it, runs it, stores the result and sends back progress and a thumbnail.

## Requirements

### 1. Tab layout (`apps/phone/`)
- A fourth tab, Images, after Bots in the existing tab bar (`tabChat`, `tabFiles`, `tabBots` in `www/index.html`); `shell.js` gains an `images` mode and an `imagesView`.
- Composer: prompt box, engine chip, content-mode badge, aspect and size chips, and an Advanced sheet (steps, seed, negative prompt). One primary button: Generate.
- Engine chip lists Auto first, then This computer, Cloud, and Pools. Each entry shows what is known: measured seconds per image, price per image, or "not measured yet".
- A run card shows engine, step progress, elapsed time and Stop. Auto shows one line saying why it picked that engine.
- Gallery of past results per thread. Tapping an image opens its receipt (engine, model, seed, size, steps, time, cost, the prompt "Sent as"), with Variations, Run again on another engine, Save and Share. Share strips metadata.
- Empty state says why and what to do next ("No image engine found. Start one on this computer or add a cloud key"). Errors name the engine and the reason. Tap targets stay 44px or larger (`docs/ux-ui-guidelines.md`).

### 2. Engine and pool layer (`packages/protocol/`, `packages/pool/`)
- Every backend is an adapter behind one interface, so the router, the pool and the phone see one shape:

  ```ts
  type ImageEngine = {
    id: string;
    kind: "local" | "cloud";
    describe(): Promise<EngineInfo>; // models, sizes, ops, contentModes, dialect, price
    health(): Promise<"healthy" | "degraded" | "down">;
    run(job: ImageJob, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<ImageResult>;
  };
  ```

- `EngineInfo.ops` is a subset of `generate`, `img2img`, `inpaint`, `upscale`, `style`. `contentModes` is `["safe"]` or `["safe", "unrestricted"]`. Schemas are zod in `packages/protocol/`, next to `PoolSchema` and `ModelCardSchema`.
- First adapters: ComfyUI and the Automatic1111/Forge web API for local engines, and one OpenAI-style images endpoint for cloud engines reached through the existing pool. Cloud keys use the existing `keyRef` indirection. No key is stored in an engine record or sent to the phone.
- Discovery: the host checks the usual local ports for known engines and lists what answers. The user can add an address by hand. Nothing is installed or started for them, except the model files the user asks for on the Models sheet (DECISIONS I83-4, I83-5).
- An image pool is a named, ordered group of engines with a strategy: `first-healthy`, `cheapest`, `fastest` or `spread` (split a batch). Built-in pools: This computer, Draft (fast engines), and Unrestricted (only engines that allow it).
- Reuse rather than rebuild: `HealthTracker` for engine health, `CapAccountant` for monthly and per-run spend caps, and the `LegCandidacy` / `policyGate` pattern for eligibility. One local GPU runs one job at a time; others queue.

### 3. Content modes (`packages/router/`, `packages/host/`, `apps/phone/`)
- Two modes. Safe is the default on every engine. Unrestricted is off until the user turns it on in Settings, and the tab shows a clear badge while it is on.
- Checks run in this order, on the host, before any network call:
  1. Hard blocks, in every mode: no sexual content involving minors, and no sexual or deceptive images of real, identifiable people. A blocked prompt is not sent anywhere and is not retried on another engine.
  2. Mode gate: in Unrestricted, only engines whose `contentModes` include it are candidates. In practice that is local engines. A cloud engine counts only if its terms allow it and the user has marked it.
  3. Safe mode on a local engine uses the prompt check plus the engine's own safety checker where it has one.
- No silent switch between modes. A Safe refusal never reroutes to an Unrestricted engine. Fallback, pools and Auto only move between engines allowed in the current mode.
- An image made in Unrestricted mode is never uploaded to a Safe-only engine as input (img2img, style, inpaint, upscale). This also binds each step of a pipeline.
- A style reference (`op: style`) takes a stored picture and matches its look in a new image. It has no strength: the prompt still sets the content. Only ComfyUI declares the op, and only when a Flux checkpoint, `flux1-redux-dev.safetensors` and `sigclip_vision_patch14_384.safetensors` are installed. A style run needs a Flux checkpoint and never falls back to another engine. A recipe cannot take a style step yet.
- Unrestricted results stay on the host and reach the phone only over the sealed control channel. Thumbnails are blurred in the gallery until tapped. Notifications and the lock screen say only "Image ready", following the existing lock-screen rule in `www/notify-text.js`.

### 4. Auto mode (`packages/router/`, `packages/ledger/`)
- Classify the prompt with rules, the way `classifyPromptCategory` does for text: photo, illustration, text in image, logo or vector, product or architecture, concept art. Also read what the job needs (op, size, input image).
- Candidates are engines that pass every gate: content mode, needed op, credentials, health, quota, spend cap and, for local engines, hardware fit.
- Score each candidate for that category from the user's own ledger: quality, seconds per image and cost per image. The preset (`savings`, `balanced`, `performance`, `max`) sets the weights. Local engines cost nothing per image, so Savings leans local and the saving is recorded like text routing savings.
- Quality comes from the user: blind A/B picks during a benchmark, and keep, discard and re-roll in normal use. Published rankings are a starting value only, kept with their source and date as the benchmark ladder does, and never blended into one hidden average.
- "Measure my engines" runs a small fixed prompt set per category on each engine. It shows the cloud cost first, obeys the caps, uses Safe prompts only, and writes one ledger row per image. It reruns when an engine, model or the hardware changes.
- With no measurements, Auto uses the published starting value, then the hardware prediction, and labels the pick "not measured yet".
- Auto returns an ordered list. On quota stop, failure or out-of-memory the run moves down the list, the same pattern as `planQuotaSwitch` for text models. Within a thread, variations stay on the same engine unless the user changes it.

### 5. Prompt dialect translator (`packages/router/`)
- Parse the prompt once into parts: subject, style terms, things to avoid, weights, aspect, size, seed.
- Write it out per engine: tag-style or plain-sentence form, that engine's weight syntax, a negative prompt where supported (otherwise folded into the text, with a note), and width and height snapped to sizes the model handles.
- Rules only, no model call, and no added content. The exact text sent is shown as "Sent as", the same idea as prompt shaping in chat.

### 6. Hybrid pipelines (`packages/router/`, `packages/host/`, `apps/phone/`)
- A recipe is an ordered list of steps (`generate`, `img2img`, `upscale`, `inpaint`), each on a named engine or Auto. Example: draft four on a fast local engine, pick one, refine on a stronger engine, upscale on a third.
- The full cost is shown before the run. Each step gets its own ledger row and its own translated prompt. Recipes are saved on the host and can be rerun.
- Each step obeys the content-mode rules in section 3.

### 7. Hardware prober (`packages/host/`)
- Reads GPU vendor, name and total and free VRAM, system RAM, CPU cores and architecture, and free disk space on the model drive. Sources: `nvidia-smi`, `rocm-smi`, macOS `sysctl` (unified memory counts as the budget), Node's `os` module, and the engine's own system report. The engine's report wins when they disagree, because it is what the engine can actually use.
- Follows the `cli-setup-probe.ts` pattern: an injected command runner so tests need no real hardware, a short timeout per command, and no blocking of host start. An unknown value is reported as unknown, never guessed.
- Result is cached under the Iris home folder and refreshed on host start and on request. Free VRAM is read again right before a local run.
- Tiers by VRAM budget: under 6 GB, 6 to 8, 12 to 16, 24 and up. A versioned data file maps model families to what they need at each precision, so new models are a data change.
- From tier and model it sets: precision or quantisation, resolution cap, batch size, memory offload mode, tiled decode, and draft step count. It names the best-fitting installed model and says when none fits.
- Measured results replace predictions. After a run, real seconds per image and peak VRAM are stored. After an out-of-memory failure the run steps down once (batch, then resolution, then precision) and the working settings are remembered.
- If another program is holding the GPU (for example a local coding model), the user is told and the job queues or, in Safe mode only, goes to a cloud engine.
- Feeds Auto a fit flag and a predicted time per local engine. Hardware details stay on the host; the phone gets a one-line summary.

### 8. What sets Iris apart
- One tab over the engines the user already has, local and cloud, with no lock-in to one vendor.
- Auto picks from the user's own measurements and taste, and says why.
- Price and time are shown before the tap, and money saved by running locally is counted.
- Prompts carry across engines, and the exact text sent is always visible.
- Runs chain across engines as saved recipes.
- The phone is a remote for the GPU at home: queue from anywhere, get a private "Image ready" notice.
- Every image has a receipt, so any result can be reproduced or rerun elsewhere.
- Later idea, not in the eight rows: "Use in repo" hands a finished image to the coding agent to add as an asset, through the normal approvals.

## Out of scope
Training or fine-tuning; installing engines (ComfyUI is installed by hand, DECISIONS I83-4); video and audio; a public gallery or sharing service; an automated image-quality scorer; any new dependency; Images in the dual-pane side view.

## Acceptance checks
- With no engine reachable, the tab shows the empty state and Generate is disabled.
- A fake engine registered in a test produces an image through the same path as a real one, with progress and a ledger row.
- In Unrestricted mode, a test proves no request is made to a Safe-only engine, including on fallback and inside a pipeline.
- A hard-blocked prompt makes no engine request in either mode.
- An Unrestricted result produces a notice whose text is exactly "Image ready".
- Given ledger rows for three fake engines, Auto returns the expected order for each preset, and skips an engine that is out of quota, unhealthy or does not fit the hardware.
- One prompt translates to the expected text for a tag-style engine and a plain-sentence engine, and the size snaps to an allowed value.
- The prober returns the expected tier and settings from canned `nvidia-smi`, `rocm-smi` and `sysctl` output, and "unknown" when every command fails.
- `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

## Assumptions (flagged)
- ComfyUI and Automatic1111/Forge are the local engines to support first. Their ports and API routes must be checked against the installed versions before building.
- Windows gives no reliable VRAM figure for non-NVIDIA cards from built-in tools, so the engine's own report is the source there.
- The hard-block check reads the prompt. It cannot see the finished image or judge an uploaded photo.
- Mode names are Safe and Unrestricted, as the board already uses.
- Published image rankings can be fetched or pasted in with a source and date; no source is chosen yet.

## Open questions (answered)
Answers are in `docs/DECISIONS.md`, IMG-1 to IMG-7. The questions are kept for reference.

1. Which engines first? The draft says ComfyUI, Automatic1111/Forge, and one cloud images endpoint through the pool.
2. May any cloud engine be used in Unrestricted mode, or local only? The draft says local only unless the user marks one whose terms allow it.
3. Is the user's own picking enough as the quality score, or is an automated scorer wanted later? That would need a new dependency.
4. For Safe mode on a local engine, is the prompt check enough, or should finished images be checked too?
5. Where do full-size images live, how long are they kept, and what is the largest image the control channel should carry? The draft sends a thumbnail first and the full image on request. The size limit has not been checked.
6. Is Unrestricted set once per host, or per thread?
7. Does "Use in repo" belong in the first build?

## Files likely touched
`packages/protocol/src/image.ts`, `packages/pool/src/image/` (adapters, registry, pools), `packages/router/src/image-gate.ts`, `image-auto.ts`, `image-dialect.ts`, `packages/ledger/` (benchmark rows), `packages/host/src/image-hardware.ts`, `image-runs.ts`, `image-store.ts`, `control.ts` (new messages), `apps/phone/www/index.html`, `shell.js`, `images-tab.js`, `css/images-tab.css`, `sw.js`, with a test beside each new file.
