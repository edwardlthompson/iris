# Feature: private media (sealed pictures)

Status: built and tested in this checkout. Not deployed. The running host (started 01:55 on 2026-12-29) has the new host code and the sealed store, but still the old ComfyUI graph and no device key, so it refuses every new picture. The new ComfyUI capture is in `packages/pool/dist` and takes effect at the next host restart. See "Open items".

## Policy

Every picture and reference image Iris keeps is private to the user.

- Each picture is sealed to every paired phone before it is stored. The host keeps only the sealed copy. It holds no key that opens it.
- Pictures never reach the device gallery. The phone has no Save, Download, Remove BG or Export SVG for them.
- The phone shows each picture blurred. The user taps it to open it on that phone.
- No agent tool returns picture bytes. The generate tool returns an id and says the picture is sealed.
- A deleted picture is overwritten before it is removed, so its old bytes cannot be read back with ordinary tools. See Storage and migration.

Privacy is not moderation. Sealing decides who can read a picture. The two floors in [image-unrestricted-routing.md](image-unrestricted-routing.md) still decide what Iris makes, and Iris adds no censor on top of them.

## Acceptance criteria

- ✅ A picture is sealed to each paired phone before it is kept. With no paired phone, nothing is generated and no engine is paid. `image-service.ts` checks this before any engine runs.
- ✅ The host keeps `images-host/images/private/<id>.sealed` and `<id>.idx.json`. The index holds the receipt without the prompt, the sent prompt or the seed.
- ✅ `image_get` answers `image_sealed` with the envelope. The phone opens it with its own key. A picture it cannot open shows "kept for another device".
- ✅ The Images grid shows each unopened picture as a blurred "Tap to reveal" card. No picture data is fetched until the user taps.
- ✅ Vary, upscale, use as reference, quick refine, compare, copy settings, retry, metadata and recipe masks open the picture on the phone first, then send its bytes with the request (`inputData`, `masks`). The host never reads a kept picture back.
- ✅ The host refuses an input it cannot take from the request, with "A kept picture is sealed to your phone".
- ✅ The phone's public key goes to the host at each pairing, because the phone sends it on every `paired` message. A key of the wrong length is refused.
- ✅ Legacy plaintext pictures and `IRISE1` pictures are sealed when the first device key arrives. Each original is shredded after its copy is sealed.
- ✅ Backups exclude `unrestricted.key`.
- ✅ ComfyUI pictures come back over the run's live feed, not from ComfyUI's folders. txt2img, img2img, style, and the studio graphs (outpaint, relight, alpha) all end in `SaveImageWebsocket`, which the custom node `custom_nodes/websocket_image_save.py` provides. A run refuses to start when that node is missing. The live check (see Tests) found no file written to ComfyUI's temp, output or input folders.
- ✅ Venice `safe_mode` follows the mode: true for Safe, false for Unrestricted.
- ✅ Deleting a picture overwrites each file that holds it (zeros, ones, then random bytes, the last pass read back) before the file is removed. A file that cannot be overwritten is kept, and the phone is told it is still there. Live since the 01:55 restart.

## Design

Sealing: `packages/host/src/media-seal.ts`. The phone side is `apps/phone/www/media-seal.js`. Both read the same vector, `packages/host/src/fixtures/media-seal-v1.json`.

- A random content key encrypts the picture with ChaCha20-Poly1305. The authenticated data is `iris-media-v1|<id>`.
- For each device, an ephemeral X25519 key agrees with the device's public key. HKDF-SHA256 (info `iris-media-wrap-v1`, salt = ephemeral key || device key) gives a wrap key, which encrypts the content key. The wrap's authenticated data is `iris-media-wrap-v1|<id>|<kid>`.
- The envelope is `{v, alg, id, recipients: [{kid, epk, wn, wk}], nonce, ct}`. `kid` is the first 16 hex digits of the SHA-256 of the device's public key. The plaintext is a 4-byte length, a JSON header (the full receipt, including the prompt and seed) and the picture bytes.

Keys

- Phone: the private key is made on first use and kept in the browser's localStorage under `iris.mediaKey.v1`. It never leaves the phone.
- Host: `<irisHome>/media-recipients.json` holds the paired devices' public keys only (`media-recipients.ts`). A phone sends its key with `media_key` each time the host sends it `paired` (after a proof or a code, `control.ts`; `boot.js`).

ComfyUI capture (`packages/pool/src/image/comfyui.ts`)

- Before any prompt is posted, the engine checks that `SaveImageWebsocket` is installed. It then opens the run's websocket with a random client id, and only then posts the prompt, so no frame can be missed.
- Each PNG frame from the output node is kept in memory. Sampler previews are ignored. The run ends on `execution_success`, and fails on `execution_error`, `execution_interrupted`, or a feed that never opens.
- An abort interrupts the prompt when its id is known, and closes the feed. After the run the engine deletes the prompt's history and frees ComfyUI's memory.
- The output node writes nothing to disk. It only sends the picture over the feed.

Storage and migration

- `image-store.ts` writes the sealed copy and the redacted index. Saving with no device key throws `NoRecipientError`, so nothing is kept.
- `migrateLegacy()` runs when a new device key arrives. It seals old plaintext pictures, and old `unrestricted/*.enc` pictures opened with the legacy `unrestricted.key`. It shreds each original after its copy is sealed. It shreds `unrestricted.key` only when no legacy picture is left.
- `remove()` shreds the sealed copy, its index, and any copy the earlier store left under the same id (`<id>.png`, `<id>.json`, `unrestricted/<id>.enc`, `unrestricted/<id>.meta.enc`). The sealed copy goes first, so a failure leaves the picture listed. `prune()` goes through `remove()` and skips a picture it cannot shred. The overwrite is in `secure-delete.ts`.

Generation and agents

- `image-service.ts` refuses a generate or reference request when no device key is registered, before any engine runs: "Nothing is generated when the picture could not be kept: no engine runs and no money is spent."
- `documents/generate-image-tool.ts` returns `{id}` and a note that the picture is sealed. The agent receives no bytes.

Decisions made by judgment, for the record

- One key per device, not one shared key: a lost phone does not expose the others.
- Fail closed: with no paired phone, nothing is generated, so no engine is paid for a picture that could not be kept.
- The phone sends its own inputs back to the host, so the host never has to read a kept picture to use it.
- Venice's `safe_mode` is on for Safe jobs. In Safe mode the model does the censoring, as the owner asked.
- ComfyUI pictures use a websocket output node, not `SaveImage` or `PreviewImage`, because both write the picture into ComfyUI's folders first.

## Limits

These are known and not fixed here.

1. A picture is sealed only to the phones paired when it was saved. A phone paired later cannot open it. The host cannot re-seal a picture without opening it.
2. The phone's key lives in that browser's storage. Clearing site data, or reinstalling, makes the pictures sealed to it unreadable. There is no key backup.
3. While a picture is made, and while an input is used, the host holds it in memory in plain form. A hosted engine such as Venice receives the prompt and returns the picture. This is not end-to-end across a third-party engine.
4. The running host still uses the old pool, whose graphs end in `PreviewImage`. Each generation in that build writes a plaintext copy to ComfyUI's temp folder before the picture is read back. Once a device key is registered, the next generation would write one, so the host must be restarted first. Iris does not delete these copies, and deleting a picture does not either. ComfyUI clears its temp folder at startup only when its assets system is off (`main.py`).
5. Video is not covered. `image-studio-pro.ts` still saves `iris_ltx` and `iris_wan` output (`SaveAnimatedWEBP`) in plain form to ComfyUI's output folder. Core ComfyUI has no websocket output for animated files, so this needs a decision (see Open items).
6. Pictures made before the first pairing stay in plain form until a device key arrives. The host store holds four plaintext pictures (`images/img-*.png`, 2026-12-06) and seven host-key pictures (14 files in `images/unrestricted`). The legacy `unrestricted.key` stays until every legacy picture is sealed. A migration that fails for a file leaves that file and the key in place.
7. The index keeps everything in the receipt except the prompt, the sent prompt and the seed. The host can see when a picture was made and which engine and size it used.
8. Agents: the locked command runner sets the working folder to the repo, but a command can name a path outside it. An agent could read the stored sealed files, which it cannot decrypt. Before the first pairing it could also read legacy plaintext pictures and the legacy key. No guard blocks those paths yet. The same is true of `master.key`.
9. Gallery search matches only the prompts of pictures opened this session.
10. `images-save.js` (the device-gallery writer) has no caller now. It is still in the repo, with its tests. Deleting it would make the no-gallery rule structural.
11. A recipe with an inpaint step needs the phone to send its masks. The host refuses the run without them.
12. The sketch-layer reference in the Images tab sets no id, so `referenceRequest` drops it. This predates this change.
13. Plaintext pictures in ComfyUI's output folder. Older files in ComfyUI's output folder were shredded with the three-pass overwrite (`secure-delete.ts`). Pictures written by the old build before the restart can still be there in plain form, and they are waiting for the owner's decision. Deleting a picture in Iris does not touch them.
14. Overwriting is not a guarantee on flash storage. The SSD controller decides where a write lands, so an older copy can survive. NIST SP 800-88 counts overwriting as "clear"; "purge" on flash needs the drive's own secure erase or a cryptographic erase. The seal has no per-picture key that the host could destroy, so a cryptographic erase is not available yet.
15. Pictures deleted before this build were removed with a plain delete. Their data may still sit in the drive's free space. A free-space wipe (`cipher /w`) would clear it. It is slow and heavy on the drive, so it needs the owner's yes.
16. Backup exports made before a deletion still hold that picture. Old exports are not rotated.
17. Retention is not running. `ImageStore.prune()` has no caller, so nothing is removed after `IMAGE_KEEP_DAYS` (30). Wiring it would delete pictures without the owner's decision.
18. `image-thumb.ts` writes a plaintext WEBP thumbnail when given an id. Only the eval CLI calls it, so the live app writes none.
19. Reference pictures sent to ComfyUI (img2img, style and similar) are uploaded to ComfyUI's input folder in plain form, and nothing removes them. Removing these after each run needs a decision on how the host finds ComfyUI's input folder.
20. The eval CLI's built copy (`packages/host/dist/eval-images-cli.js`) still reads pictures back from ComfyUI's history and `/view`. Since the pool swap, its runs would time out, because the graphs write nothing to disk. The source (`packages/host/src/supervisor/evals/images/cli.ts`) is updated; the built copy changes at the next host build.

## Migration and rollout

- Before the restart, check `~/.iris/inflight-runs.json` and `~/.iris/cli-runs.json`, the host's `claude.exe` children, and the newest file in `~/.iris/stream`. Do not restart while a run is still writing.
- Restart the host so it loads the new pool. The host's chunks import `@iris/pool` from `packages/pool/dist` at startup and do not inline it, so the pool swap needs no host rebuild. The watchdog restarts the host from `packages\host\dist`.
- The phone shell is version 400 (`app-version.js`; cache `iris-shell-v400`). The Android bundle matches it: "Android bundled web assets match www" passes. The APK was installed on both test phones at 02:00 on 2026-12-29. The desktop app's embedded copy could not be checked from the binary, so rebuild it after any change to `apps/phone/www`.
- Registration: the first device key turns the host from refusing pictures to keeping them. At that point `migrateLegacy` seals the 11 older pictures and shreds their originals.

## Smoke scenario

1. _Given_ a phone has paired and sent its public key (`media_key`)
2. _When_ the user makes a picture
3. _Then_ the host keeps the picture sealed to that key only, the phone shows it blurred until it is tapped, and no plaintext copy is written to ComfyUI's temp, output or input folders. This holds once the host runs the websocket pool (see Open items).
4. _Given_ no device key is registered
5. _When_ the user asks for a picture
6. _Then_ the host refuses before any engine runs, so no money is spent
7. _Given_ a sealed picture is deleted
8. _When_ the delete runs
9. _Then_ the file is overwritten in three passes, read back, unlinked and confirmed gone. If the overwrite or the removal cannot be confirmed, the call throws and the file stays where it is.

## Container map

| Layer | Path |
|---|---|
| Sealing and opening (ChaCha20-Poly1305, X25519 wrap, HKDF-SHA256) | `packages/host/src/media-seal.ts`, `apps/phone/www/media-seal.js` |
| Device public keys on the host | `packages/host/src/media-recipients.ts` |
| Key handover on pairing (`media_key`) | `packages/host/src/control.ts`, `apps/phone/www/boot.js` |
| Picture store, refusal without a key, legacy migration | `packages/host/src/image-service.ts`, `packages/host/src/image-store.ts` |
| Three-pass overwrite on delete | `packages/host/src/secure-delete.ts` |
| ComfyUI capture over the websocket (no disk) | `packages/pool/src/image/comfyui.ts` |
| Shared test vector | `packages/host/src/fixtures/media-seal-v1.json` |
| Feature doc | `docs/features/private-media.md` |

## Tests

Automated: yes

Host

- `media-seal.test.ts`: sealing, the shared vector, tamper and id checks, and that the host cannot open what it sealed.
- `media-recipients.test.ts`.
- `image-store.test.ts`: no plaintext on disk, the phone opens it, the host cannot, no-device refusal, list redaction, prune, migration of both legacy forms, and an unreadable legacy file kept. Also: each file is overwritten before removal, the earlier store's copies go with the picture, a picture that cannot be shredded stays whole, prune skips it, and the migration shreds its originals and the old key.
- `secure-delete.test.ts`: the bytes just before the cut are overwritten, empty and missing files, a folder and a link are refused, and a file is left in place when something fails.
- `image-service.test.ts`, `image-service-reference.test.ts`: the sealed reply, the no-device refusal, input bytes, and reference error kinds. A picture that cannot be shredded is reported as still kept.
- `image-runner.test.ts`, `image-runner-img2img.test.ts`, `image-runner-style.test.ts`, `image-pipeline.test.ts`, `image-recipes.test.ts`: inputs come from the request.
- `control-pair.test.ts`: a paired phone's key is kept once, and a key of the wrong length is refused.
- `section-d.test.ts` (D-024): `unrestricted.key` is never exported.
- `section-e.test.ts` (E-042): a corrupt legacy key is never overwritten.
- `documents/generate-image-tool.test.ts`: id only, no bytes, refusal text.

Pool

- `comfyui.test.ts` (21 tests): graph shapes; a run on the live feed, whose events are open, prompt and close, with no `/view` or `/history` call; sampler previews ignored; a non-PNG frame on the output node fails; execution errors and interruptions fail with the reason; abort interrupts and closes the feed; a run refuses to start without `SaveImageWebsocket`; checkpoint choice and the split Flux checkpoint.
- `comfyui-no-disk.test.ts` (5 tests): every txt2img, img2img, style, outpaint, relight and alpha cutout graph ends in `SaveImageWebsocket`, and none contains `SaveImage` or `PreviewImage`.
- `comfyui-img2img.test.ts`, `comfyui-style.test.ts`: the reference upload and the picture from the feed, through `comfy-feed-fake.ts`, which imitates ComfyUI's HTTP and websocket. The fake is a test helper, not a test.
- `comfyui-live.test.ts` (1 test): runs on this PC's real ComfyUI, and only when `IRIS_COMFY_LIVE=1`. It makes one 512×512 picture with a fast checkpoint and fails if any file is created or changed in ComfyUI's temp, output or input folders.
- `venice-images.test.ts`: `safe_mode` per mode.

Phone

- `apps/phone/src/media-seal.test.ts`: the phone's open matches the shared vector, and the RFC 7748 check.
- `apps/phone/src/images-sealed.test.ts`: reveal on tap, no save or fetch loop, the key is sent at pairing, and the shell cache and version (402).
- `apps/phone/src/images-gallery-menu.test.ts`, `images-recipes.test.ts`, `sprint-e.test.ts`: the menu has no save, Remove BG or Export SVG.
- `apps/phone/src/chat-ui-markdown.test.ts`: "Android bundled web assets match www".

Last run

- 02:16 on 2026-12-29: the live check passed in 12 s. It made a 512×512 PNG, reached 4 of 4 steps, and no file was created or changed in ComfyUI's temp, output or input folders.
- 02:19: host and pool image suites, 162 tests passed, with the live file skipped (it is gated). Host typecheck clean.
- 02:22: pool typecheck clean. `comfyui-no-disk.test.ts` (5) and `comfyui.test.ts` (21) pass.
- Phone: the six files above pass, 50 tests, after the version expectation moved from 399 to 400.
- Earlier run, before the ComfyUI change: the host image, media, pairing, section-d and section-e, typography, generate-image and backup suites passed (28 files, 282 tests, 2 skipped). `control-keepalive` failed once under load and passes when run alone.

## Fallback validation

Automated tests exist. From the repo root:

- `node node_modules/vitest/vitest.mjs run packages/host/src/media-seal.test.ts packages/host/src/media-recipients.test.ts packages/host/src/secure-delete.test.ts packages/host/src/image-store.test.ts packages/host/src/image-service.test.ts packages/host/src/image-service-reference.test.ts packages/host/src/image-runner.test.ts packages/host/src/image-runner-img2img.test.ts packages/host/src/image-runner-style.test.ts packages/host/src/image-pipeline.test.ts packages/host/src/image-recipes.test.ts packages/host/src/control-pair.test.ts packages/host/src/section-d.test.ts packages/host/src/section-e.test.ts packages/host/src/documents/generate-image-tool.test.ts`
- `node node_modules/vitest/vitest.mjs run packages/pool/src/image` (the live file skips unless its variable is set)
- `IRIS_COMFY_LIVE=1 node node_modules/vitest/vitest.mjs run packages/pool/src/image/comfyui-live.test.ts` (needs ComfyUI at 127.0.0.1:8188 with a checkpoint installed; makes one picture on the GPU)
- `node node_modules/vitest/vitest.mjs run apps/phone/src/media-seal.test.ts apps/phone/src/images-sealed.test.ts apps/phone/src/images-gallery-menu.test.ts apps/phone/src/images-recipes.test.ts apps/phone/src/sprint-e.test.ts apps/phone/src/chat-ui-markdown.test.ts`
- `node node_modules/typescript/bin/tsc --noEmit -p packages/host/tsconfig.json`
- `node node_modules/typescript/bin/tsc --noEmit -p packages/pool/tsconfig.json`

Repo checks, from the repo root: `bash scripts/check-file-limits.sh` (pure logic files stay within the line limit) and `bash scripts/check-file-encoding.sh`.

Use `tsc --noEmit`. `pnpm typecheck` writes into the host's dist.

## Open items (need the owner)

- Restart the host to load the new pool. Do this only when no run is live, because a restart stops a run in progress.
- Register a device key: open Iris on a paired phone or on the desktop app. Until a key is registered, the host refuses every new picture, and older pictures stay where they are.
- Decide what to do with any plaintext pictures left in ComfyUI's output folder by older builds: shred them, or move them somewhere sealed.
- Decide video output (`SaveAnimatedWEBP`) and reference uploads in ComfyUI's input folder. Options: shred each upload after its run (needs the input folder path), or a custom node that takes the picture inline.
- Rebuild the host's eval CLI (`packages/host/dist/eval-images-cli.js`) at the next host build.
- An on-device check: generate one picture on the phone, then confirm no file appears in ComfyUI's temp, output or input folders. Not run yet.
- A free-space wipe (`cipher /w`) of the system drive, for pictures deleted before this build. Slow; needs the owner's yes.
- Whether to run the 30-day prune, and how often.
- Whether to delete or rotate old backup exports.
- Shredding any temp copies the old build leaves behind needs ComfyUI's temp folder path, which Iris does not have.
