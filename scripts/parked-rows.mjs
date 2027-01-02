#!/usr/bin/env node
/**
 * Status of each parked BUILD_PLAN row (decision PK-4). Read-only: it checks every row's prerequisites and prints what is
 * ready, what is blocked by a technical or upstream fact, what needs the owner, and what is paused on purpose, with the
 * one step that moves each row on. It never downloads, installs, restarts a process, changes a setting, or prints a
 * device serial.
 *
 *   node scripts/parked-rows.mjs          table
 *   node scripts/parked-rows.mjs --json   machine-readable
 */
import { execFileSync } from "node:child_process";
import { connect } from "node:net";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listReadyDevices, publicDevice } from "./lib/adb.mjs";
import { readGgufHeader } from "./lib/gguf-header.mjs";

export const STATES = ["ready", "blocked", "owner", "paused"];
const PHONE_MODEL = "CPH2655";
const LLAMA_TAGS = ["b13841", "b13842"];
const MUSE_FILE = "Muse-Glimmer-1.5-30B-Q4_K_M.gguf";
export const APK = "apps/phone/android/app/build/outputs/apk/debug/app-debug.apk";
const REPO = "edwardlthompson/iris";
const S93_REPO = "ArmorerLabs/Armorer-Gauntlet";

export function irisHomeDir(env = process.env) {
  return env.IRIS_HOME || join(homedir(), ".iris");
}

/** Compares dotted numeric versions. Returns a negative number, zero or a positive number. */
export function compareVersions(a, b) {
  const pa = String(a).split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b).split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

const ready = (blocker, next) => ({ state: "ready", blocker, next });
const blocked = (blocker, next) => ({ state: "blocked", blocker, next });
const owner = (blocker, next) => ({ state: "owner", blocker, next });
const paused = (blocker, next) => ({ state: "paused", blocker, next });

/** The live host's restart gate, shared by the device checks that need the CI and alert code loaded (PK-1, PK-2). */
function hostRestartGate(p, device) {
  if (!device) return blocked("The test phone (CPH2655) is not attached.", "Connect and unlock the test phone, then rerun this status.");
  if (p.streamAgeMinutes !== null && p.streamAgeMinutes < 5) {
    return blocked("The live host has a run in progress (its stream was written under 5 minutes ago).", "Wait for the run to end. Then the host restart needs the owner's yes.");
  }
  if (!p.liveHostListening) return blocked("The live host is not listening on port 7842.", "Start the host with the owner's yes.");
  return owner(
    "The live host may have started before the CI alert gate and the PWA CI line were written. Until it restarts, it sends no ci_finished for the new code.",
    "Owner: restart the live host while no run is active. Then run scripts/android-smoke.mjs --model CPH2655 --apk <debug APK>, and read the CI line.",
  );
}

const ROWS = [
  {
    id: "android18",
    title: "Android 18 Beta 2 smoke (P2)",
    evaluate: (p) => {
      if (p.phones.some((d) => d.sdk === 38)) {
        return ready("An Android 18 device is attached.", `node scripts/android-smoke.mjs --api 38 --apk ${APK} --launch`);
      }
      if (p.avds.includes("android18-beta2") && p.virtualization === false) {
        return owner(
          "The android18-beta2 AVD exists, but firmware virtualization is off (VirtualizationFirmwareEnabled=False), so it cannot boot.",
          "Owner: enable SVM in the BIOS. Then start android18-beta2 by hand and run the smoke command with --api 38.",
        );
      }
      return blocked("No Android 18 device is attached, and no usable Android 18 AVD was found.", "Attach an Android 18 device, or create an Android 18 AVD.");
    },
  },
  {
    id: "llamacpp",
    title: "llama.cpp b13842+ decode benchmark (P3)",
    evaluate: (p) => {
      const missing = LLAMA_TAGS.filter((t) => !p.llama.builds.includes(t));
      const t = p.llama.target;
      const draftNote = t
        ? `The target is ${t.architecture} (${t.vocabCount} tokens, ${t.tokenizerPre} pre-tokenizer). ${p.llama.matchingDrafts.length === 0 ? "No draft on disk shares that tokenizer" : `${p.llama.matchingDrafts.length} draft(s) on disk share that tokenizer`}, so only decode is measured.`
        : "The target model was not found on disk.";
      if (missing.length === 0 && t) {
        return ready(draftNote, `node scripts/llamacpp-bench.mjs --target "${t.file}" --build <b13841 dir> --build <b13842 dir>`);
      }
      return owner(
        `Missing builds: ${missing.join(", ")}. Each is the win-cpu-x64 zip from ggml-org/llama.cpp: b13841 is 27,845,316 bytes and b13842 is 27,846,331 bytes. ${draftNote}`,
        `Owner: approve the two downloads. Unzip each into ${p.llama.home}\\bench\\llama.cpp\\<tag>, then run scripts/llamacpp-bench.mjs.`,
      );
    },
  },
  {
    id: "str02",
    title: "STR-02 diarization and transcription (P3)",
    evaluate: (p) =>
      p.speaker.segmentation && p.speaker.embedding
        ? blocked("The speaker models are on disk, but the diarization flow is not wired yet.", "Wire the flow (not started).")
        : owner(
            "Needs two models from github.com/k2-fsa/sherpa-onnx releases: sherpa-onnx-pyannote-segmentation-3-0.tar.bz2 (6,958,444 bytes) and 3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx (29,596,979 bytes), 36.6 MB together.",
            "Owner: approve the 36.6 MB download.",
          ),
  },
  {
    id: "gap08",
    title: "GAP-08 meeting capture (P3)",
    evaluate: () => blocked("Needs FU-06 (the paired-phone recorder) and STR-02 (the speaker models) first.", "Finish FU-06 and STR-02."),
  },
  {
    id: "fu05",
    title: "FU-05 CI-line device check (P1)",
    evaluate: (p) => hostRestartGate(p, p.phones.find((d) => d.model === PHONE_MODEL)),
  },
  {
    id: "gap09",
    title: "GAP-09 phone alerts (P1)",
    evaluate: (p) => hostRestartGate(p, p.phones.find((d) => d.model === PHONE_MODEL)),
  },
  {
    id: "str10",
    title: "STR-10 lock-screen status line (P3)",
    evaluate: () => blocked("Needs the FU-05 device check first.", "Run the FU-05 check, then look at the lock screen on the test phone."),
  },
  {
    id: "fu06",
    title: "FU-06 phone meeting recorder (P2)",
    evaluate: () =>
      owner(
        "Needs the test phone (attached over adb) and the microphone permission, a system setting.",
        "Owner: approve the permission on the test phone, then a recording test.",
      ),
  },
  {
    id: "str04",
    title: "STR-04 phone voice device test (P3)",
    evaluate: () =>
      owner("Needs a person to speak into the test phone and allow the microphone.", "Owner: run the voice test on the test phone."),
  },
  {
    id: "merge89",
    title: "Merge Dependabot #89 (AUTO)",
    evaluate: (p) => {
      if (p.pr89.state !== "OPEN") return blocked(`PR 89 is ${p.pr89.state}.`, "Nothing to merge.");
      if (p.allowAutoMerge === false) {
        return owner(
          `The repository setting 'Allow auto-merge' is off, so GitHub rejects the auto-merge step (enablePullRequestAutoMerge). PR 89 is ${p.pr89.state}, mergeable: ${p.pr89.mergeable}.`,
          "Owner: turn on 'Allow auto-merge' in the repository settings, or merge by hand, then approve the merge.",
        );
      }
      return owner(`PR 89 is ${p.pr89.state}, mergeable: ${p.pr89.mergeable}.`, "Owner: approve the merge.");
    },
  },
  {
    id: "merge86",
    title: "Merge release #86 (chore(main): release 1.10.0)",
    evaluate: (p) =>
      p.pr86.state === "OPEN"
        ? owner("PR 86 is open. Release PRs get no CI run, so CI on main is the check.", "Owner: approve the merge once CI on main is green.")
        : blocked(`PR 86 is ${p.pr86.state}.`, "Nothing to merge."),
  },
  {
    id: "icon",
    title: "icon-factory: Blender renders (P3)",
    evaluate: (p) =>
      p.blenderInstalled
        ? ready("Blender is installed.", "Follow docs/features/icon-factory.md.")
        : owner(
            "Blender is not installed. The Windows installer is blender-5.3.1-windows-x64.msi from download.blender.org, 383,569,920 bytes.",
            "Owner: approve the Blender install.",
          ),
  },
  {
    id: "tauri",
    title: "Tauri bump to 2.14.x (P2)",
    evaluate: (p) =>
      p.tauriMaxStable && compareVersions(p.tauriMaxStable, "2.14.0") >= 0
        ? ready(`crates.io lists tauri ${p.tauriMaxStable}.`, "Follow docs/specs/tauri-2-14-bump-plan.md.")
        : blocked(
            `The newest stable tauri on crates.io is ${p.tauriMaxStable ?? "unknown"}, below 2.14.0.`,
            "Wait for crates.io to list 2.14.x, then rerun this status.",
          ),
  },
  {
    id: "s9306",
    title: "S93-06 push state (blocked)",
    evaluate: (p) => {
      if (p.s9306Repo === true) return ready(`${S93_REPO} resolves.`, "Re-run the S93-06 brief.");
      if (p.s9306Repo === null) return blocked("The gh CLI could not be run to check the repository.", "Run gh auth status, then rerun this status.");
      return owner(`${S93_REPO} does not resolve on GitHub (not found).`, "Owner: give the correct repository name, or drop S93-06.");
    },
  },
  {
    id: "macos",
    title: "macOS packaging and notarization (BL-6)",
    evaluate: () =>
      paused("Needs a Mac with macOS and Xcode, and an Apple Developer account for notarization. BL-6 is paused by decision.", "Revisit when a Mac is available."),
  },
  {
    id: "ios",
    title: "iOS companion app (BL-7)",
    evaluate: () =>
      paused("Needs a Mac, Xcode and a $99/yr Apple Developer account. BL-7 is paused by decision.", "Revisit when a Mac and the account are available."),
  },
  {
    id: "bl1",
    title: "Google Cloud OAuth client (BL-1)",
    evaluate: () =>
      paused("The owner kept it paused on 2026-12-26. It needs the owner's client and refresh token in ~/.iris/connectors.json.", "Owner action only."),
  },
  {
    id: "bl2",
    title: "Slack token and SMTP password (BL-2)",
    evaluate: () =>
      paused("The owner kept it paused on 2026-12-26. It needs the owner's credentials in ~/.iris/connectors.json.", "Owner action only."),
  },
  {
    id: "muse197",
    title: "#197 Muse Glimmer GGUF import",
    evaluate: (p) =>
      paused(
        p.llama.target
          ? `The owner kept it paused on 2026-12-26 to save disk. The ${Math.round(p.llama.target.bytes / 1e9)} GB GGUF is still on disk.`
          : "The owner kept it paused on 2026-12-26 to save disk.",
        "Owner: say whether to delete the file. Deleting it needs your yes.",
      ),
  },
];

/** Applies each row's rule to the probes. Returns one result per row, in board order. */
export function evaluateRows(p) {
  return ROWS.map((row) => ({ id: row.id, title: row.title, ...row.evaluate(p) }));
}

/** A fixed-width table for the terminal. */
export function formatTable(rows) {
  const lines = [`${"ID".padEnd(10)} ${"STATE".padEnd(8)} ${"ROW".padEnd(40)} BLOCKER / NEXT`];
  for (const r of rows) {
    lines.push(`${r.id.padEnd(10)} ${r.state.padEnd(8)} ${r.title.slice(0, 40).padEnd(40)} ${r.blocker}`);
    lines.push(`${"".padEnd(10)} ${"".padEnd(8)} ${"".padEnd(40)} next: ${r.next}`);
  }
  return lines.join("\n");
}

/** Runs a gh command. `ran` is false only when the program is missing, so a failed lookup still counts as an answer. */
function runTool(file, args, timeout = 60_000) {
  try {
    return { ran: true, ok: true, stdout: execFileSync(file, args, { encoding: "utf8", timeout, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }) };
  } catch (err) {
    return { ran: err?.code !== "ENOENT", ok: false, stdout: "" };
  }
}

function tryRun(file, args, timeout = 30_000) {
  try {
    return execFileSync(file, args, { encoding: "utf8", timeout, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    return null;
  }
}

function sdkDir() {
  const local = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
  return process.env.ANDROID_HOME || join(local, "Android", "Sdk");
}

function listAvds() {
  const emulator = join(sdkDir(), "emulator", process.platform === "win32" ? "emulator.exe" : "emulator");
  const out = tryRun(emulator, ["-list-avds"]);
  return out ? out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
}

function virtualizationFirmware() {
  if (process.platform !== "win32") return null;
  const out = tryRun("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_Processor | Select-Object -First 1).VirtualizationFirmwareEnabled"]);
  if (out === null) return null;
  const word = out.trim().toLowerCase();
  return word === "true" ? true : word === "false" ? false : null;
}

function blenderPresent() {
  const root = "C:\\Program Files\\Blender Foundation";
  try {
    return readdirSync(root).some((d) => existsSync(join(root, d, "blender.exe")));
  } catch {
    return false;
  }
}

function llamaProbe(home) {
  const target = join(home, "models", "llamacpp", MUSE_FILE);
  const builds = LLAMA_TAGS.filter((t) => existsSync(join(home, "bench", "llama.cpp", t, "llama-bench.exe")));
  const draftDir = join(home, "models", "llamacpp", "draft");
  const drafts = existsSync(draftDir)
    ? readdirSync(draftDir).filter((f) => f.endsWith(".gguf")).map((f) => {
        try {
          return { file: join(draftDir, f), ...readGgufHeader(join(draftDir, f)) };
        } catch {
          return null;
        }
      }).filter(Boolean)
    : [];
  let targetInfo = null;
  if (existsSync(target)) {
    try {
      targetInfo = { file: target, ...readGgufHeader(target) };
    } catch {
      targetInfo = null;
    }
  }
  const matchingDrafts = targetInfo
    ? drafts.filter((d) => d.vocabCount === targetInfo.vocabCount && d.tokenizerPre === targetInfo.tokenizerPre)
    : [];
  return { home, builds, draftFiles: drafts.map((d) => d.file), matchingDrafts, target: targetInfo };
}

function tauriMaxStable() {
  const out = tryRun("curl", ["-s", "-m", "30", "-A", "iris-build-check/1.0", "https://crates.io/api/v1/crates/tauri"]);
  try {
    return JSON.parse(out).crate.max_stable_version ?? null;
  } catch {
    return null;
  }
}

function repoResolves(name) {
  const r = runTool("gh", ["repo", "view", name, "--json", "nameWithOwner"]);
  return r.ran ? r.ok : null;
}

function prState(n) {
  const r = runTool("gh", ["pr", "view", String(n), "--repo", REPO, "--json", "state,mergeable"]);
  try {
    return JSON.parse(r.stdout);
  } catch {
    return { state: "UNKNOWN", mergeable: "UNKNOWN" };
  }
}

function allowAutoMerge() {
  const r = runTool("gh", ["api", `repos/${REPO}`, "--jq", ".allow_auto_merge"]);
  return r.ran && r.ok ? r.stdout.trim() === "true" : null;
}

function portOpen(port, host = "127.0.0.1", timeout = 1500) {
  return new Promise((done) => {
    const socket = connect({ port, host });
    const finish = (ok) => {
      socket.destroy();
      done(ok);
    };
    socket.setTimeout(timeout, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function streamAgeMinutes(dir) {
  try {
    const files = readdirSync(dir).map((f) => statSync(join(dir, f)).mtimeMs);
    return files.length ? Math.round((Date.now() - Math.max(...files)) / 60_000) : null;
  } catch {
    return null;
  }
}

/** Collects the facts the rules read. Every probe fails soft: an unknown fact is null or false, never a thrown error. */
export async function gatherProbes({ home = irisHomeDir() } = {}) {
  const modelsDir = join(home, "models");
  return {
    phones: listReadyDevices().map(publicDevice),
    avds: listAvds(),
    virtualization: virtualizationFirmware(),
    blenderInstalled: blenderPresent(),
    llama: llamaProbe(home),
    tauriMaxStable: tauriMaxStable(),
    s9306Repo: repoResolves(S93_REPO),
    pr89: prState(89),
    pr86: prState(86),
    allowAutoMerge: allowAutoMerge(),
    liveHostListening: await portOpen(7842),
    streamAgeMinutes: streamAgeMinutes(join(home, "stream")),
    speaker: {
      segmentation: existsSync(join(modelsDir, "speaker", "sherpa-onnx-pyannote-segmentation-3-0")),
      embedding: existsSync(join(modelsDir, "speaker", "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx")),
    },
  };
}

async function main(argv) {
  const json = argv.includes("--json");
  const probes = await gatherProbes();
  const rows = evaluateRows(probes);
  if (json) {
    const { phones, avds, virtualization, blenderInstalled, tauriMaxStable: tauri, llama, liveHostListening, streamAgeMinutes: age } = probes;
    console.log(JSON.stringify({ checkedAt: new Date().toISOString(), rows, facts: { phones, avds, virtualization, blenderInstalled, tauriMaxStable: tauri, llama, liveHostListening, streamAgeMinutes: age } }, null, 2));
  } else {
    console.log(formatTable(rows));
  }
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
