---
name: emulator
description: Run the local AOSP emulator and instrumented tests. Use when /emulator or Android device smoke.
disable-model-invocation: false
---

# Local Android emulator

See also: `.claude/commands/emulator.md`, `modules/android/MODULE.md`

```bash
python3 scripts/agent-run.py run-android-emulator-local
python3 scripts/agent-run.py run-android-emulator-local -- --if-device

```

Missing SDK, hypervisor, or licenses → SKIP exit 0. Do not `git push`. Do not `adb reboot` or wipe a device this script did not start. First image download needs `[ADB]` `sdkmanager --licenses`. Force skip: `ANDROID_EMULATOR_LOCAL=0`.

## USB device (no KVM)

When `check-local-compute` shows `kvm=no`, use a phone:

1. Install a persistent udev rule (see `docs/LINUX_DEV.md` — vendor id from `lsusb`, `plugdev` group).
2. Unlock the phone; accept the **Allow USB debugging** RSA prompt once.
3. `export ANDROID_SERIAL=<serial>` then `./gradlew connectedDebugAndroidTest` (or `/emulator --if-device` when wired).

Do not rely on `sudo chmod` of `/dev/bus/usb/*` every session — fix udev instead.

## Command steps

> Skills: `.claude/skills/emulator/`

Run AOSP instrumented tests on this machine. Do **not** `git push`. Do **not** `adb reboot` or wipe a device this script did not start. `/ship` does not require this.

## Run

```bash
python3 scripts/agent-run.py run-android-emulator-local
```

- Missing SDK, hypervisor, or licenses → **SKIP exit 0** (not a failure).
- If adb already lists a `device`, tests run on that device and the script will not kill it.
- Otherwise the script may start AVD `goldenpath-api34` (`-gpu host`, then `swiftshader_indirect`). Pass `--keep-emulator` to leave it running.
- First image download needs `[ADB]` license accept (`sdkmanager --licenses`). The script never auto-accepts licenses.

`/gates` uses `--if-device` only (no silent image pull):

```bash
python3 scripts/agent-run.py run-android-emulator-local -- --if-device
```

Force skip: `ANDROID_EMULATOR_LOCAL=0`.

See `modules/android/MODULE.md` and `examples/android/README.md`. GitHub `android-instrumented` remains backup.

Begin now.
