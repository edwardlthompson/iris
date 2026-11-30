# Feature: desktop dictation

Speech to text for the composer in the Windows desktop app. The Tauri shell starts `packaging/windows/dictate.ps1`, streams 16 kHz, 16-bit, mono PCM into it, and reads back one line: `IRIS_DICTATE_TEXT:<words>` or `IRIS_DICTATE_ERROR:<message>`. The recognizer order is whisper.cpp (installed by `packaging/windows/install-whisper.ps1`), then the Windows speech recognizer.

## Acceptance criteria

- 🔲 User-visible behavior: press the mic in the desktop composer, speak a sentence, press again; the words appear in the box.
- 🔲 Named primary CTA: the mic button (one per view).
- 🔲 Empty state: near-silence (RMS below 120) returns no words and no error.
- 🔲 Error / loading: with no recognizer installed, the message says to add a language in Windows Settings. A recognizer that stalls ends after 30 s with "the recognizer returned nothing".
- 🔲 Offline behavior: whisper runs locally. Without a whisper install, the Windows recognizer is used.
- 🔲 Accessibility: the mic button is reachable with Tab and announces its state.
- 🔲 i18n: none. The dictation messages are English only.

## Smoke scenario

1. _Given_ the desktop app is running on Windows
2. _When_ the user presses the mic, speaks one sentence, and presses it again
3. _Then_ the sentence appears in the composer, with no errors in the console

## Container map

| Layer | Path |
|-------|------|
| Logic | `packaging/windows/dictate.ps1` |
| Shell wiring | `apps/desktop/src-tauri/src/main.rs` (`dictate_start`, `dictate_push`, `dictate_stop`) |
| Install | `packaging/windows/install-whisper.ps1` |
| View | `apps/phone/www/voice-desktop.js`, `apps/phone/www/voice-ui.js` |
| Tests | `apps/phone/src/voice-desktop.test.ts` (the view side) |

## Tests

- Automated: no. The recognizers need a microphone, a Windows speech language pack, or a whisper.cpp model, and the script runs only on Windows. The repo has no Windows-only harness that could drive them.
- Coverage: the view side is unit-tested in `voice-desktop.test.ts`. The Rust wiring is checked by `cargo check`. The script is checked by the PowerShell parser.

## Fallback validation

- Why tests are not feasible: see Tests above.
- Repo gate (from the repo root): `bash scripts/validate-bootstrap.sh --agent`
- Command (compile and parse checks, run from the repo root):

```powershell
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
$e = $null
[void][System.Management.Automation.Language.Parser]::ParseFile('packaging/windows/dictate.ps1', [ref]$null, [ref]$e)
if ($e) { $e | ForEach-Object { $_.Message }; exit 1 } else { 'dictate.ps1 parses' }
```

- Manual check on Windows before release:
  1. Press the mic, say one sentence, press again. Expect the sentence in the box.
  2. Stay silent for five seconds, then press again. Expect an empty result and no error.

## Notes

- `dictate_stop` waits at most 30 s for the recognizer, then kills it.
- The script stops reading after three recognize calls in a row that return no phrase and no progress through the audio, so a stalled recognizer cannot spin.
- Silence threshold: RMS below 120 (about -48 dBFS) returns no words, because whisper invents a word for silence.
