import assert from "node:assert/strict";
import { test } from "node:test";
import { STATES, compareVersions, evaluateRows, formatTable } from "./parked-rows.mjs";

const BASE = {
  phones: [],
  avds: [],
  virtualization: true,
  blenderInstalled: false,
  llama: {
    home: "H",
    builds: [],
    draftFiles: [],
    matchingDrafts: [],
    target: {
      file: "M.gguf",
      bytes: 17_306_348_160,
      architecture: "muse-glimmer",
      vocabCount: 202048,
      tokenizerPre: "llama4",
      tokenizerModel: "gpt2",
    },
  },
  tauriMaxStable: "2.13.1",
  s9306Repo: false,
  pr89: { state: "OPEN", mergeable: "MERGEABLE" },
  pr86: { state: "OPEN", mergeable: "MERGEABLE" },
  allowAutoMerge: false,
  liveHostListening: true,
  streamAgeMinutes: 60,
  speaker: { segmentation: false, embedding: false },
};

const withProbes = (patch = {}) => ({ ...BASE, ...patch, llama: { ...BASE.llama, ...(patch.llama ?? {}) } });
const rowOf = (probes, id) => evaluateRows(probes).find((r) => r.id === id);
const PHONE = { model: "CPH2655", sdk: 37, release: "17" };

test("compares dotted versions numerically", () => {
  assert.ok(compareVersions("2.13.1", "2.14.0") < 0);
  assert.equal(compareVersions("2.14.0", "2.14.0"), 0);
  assert.ok(compareVersions("2.14.1", "2.14.0") > 0);
  assert.ok(compareVersions("2.9.0", "2.14.0") < 0);
});

test("every row has a known state, a blocker and a next step", () => {
  for (const r of evaluateRows(BASE)) {
    assert.ok(STATES.includes(r.state), `${r.id} has state ${r.state}`);
    assert.ok(r.blocker.length > 0, `${r.id} has a blocker text`);
    assert.ok(r.next.length > 0, `${r.id} has a next step`);
  }
});

test("Android 18 is ready with an API 38 device, owner-gated when the BIOS blocks the AVD, blocked otherwise", () => {
  assert.equal(rowOf(withProbes({ phones: [{ model: "X", sdk: 38, release: "18" }] }), "android18").state, "ready");
  const bios = rowOf(withProbes({ avds: ["android18-beta2"], virtualization: false }), "android18");
  assert.equal(bios.state, "owner");
  assert.match(bios.blocker, /VirtualizationFirmwareEnabled=False/);
  assert.equal(rowOf(withProbes(), "android18").state, "blocked");
});

test("llama.cpp needs both builds; it names the download sizes when they are missing", () => {
  const row = rowOf(withProbes(), "llamacpp");
  assert.equal(row.state, "owner");
  assert.match(row.blocker, /27,845,316/);
  assert.match(row.blocker, /27,846,331/);
  assert.match(row.blocker, /202048 tokens/);
  const ready = rowOf(withProbes({ llama: { builds: ["b13841", "b13842"] } }), "llamacpp");
  assert.equal(ready.state, "ready");
  assert.match(ready.next, /llamacpp-bench\.mjs/);
});

test("llama.cpp is owner-gated when the target model is not on disk", () => {
  const row = rowOf(withProbes({ llama: { target: null } }), "llamacpp");
  assert.equal(row.state, "owner");
  assert.match(row.blocker, /not found/);
});

test("STR-02 needs the 36.6 MB speaker models, and is blocked once they are present", () => {
  const owner = rowOf(withProbes(), "str02");
  assert.equal(owner.state, "owner");
  assert.match(owner.blocker, /36\.6 MB/);
  assert.equal(rowOf(withProbes({ speaker: { segmentation: true, embedding: true } }), "str02").state, "blocked");
});

test("the CI-line and alert checks need the phone, a quiet host, and the owner's restart", () => {
  const noPhone = rowOf(withProbes(), "fu05");
  assert.equal(noPhone.state, "blocked");
  assert.match(noPhone.blocker, /not attached/);

  const busy = rowOf(withProbes({ phones: [PHONE], streamAgeMinutes: 2 }), "gap09");
  assert.equal(busy.state, "blocked");
  assert.match(busy.blocker, /in progress/);

  const down = rowOf(withProbes({ phones: [PHONE], liveHostListening: false }), "fu05");
  assert.equal(down.state, "blocked");

  const restart = rowOf(withProbes({ phones: [PHONE] }), "fu05");
  assert.equal(restart.state, "owner");
  assert.match(restart.next, /restart the live host/);
});

test("STR-10 waits on the FU-05 device check", () => {
  assert.equal(rowOf(withProbes(), "str10").state, "blocked");
});

test("the #89 merge names the repository setting when auto-merge is off", () => {
  const off = rowOf(withProbes({ allowAutoMerge: false }), "merge89");
  assert.equal(off.state, "owner");
  assert.match(off.blocker, /Allow auto-merge/);
  const on = rowOf(withProbes({ allowAutoMerge: true }), "merge89");
  assert.equal(on.state, "owner");
  assert.doesNotMatch(on.blocker, /Allow auto-merge/);
  assert.equal(rowOf(withProbes({ pr89: { state: "MERGED", mergeable: "UNKNOWN" } }), "merge89").state, "blocked");
});

test("Tauri stays blocked below 2.14.0 and is ready at 2.14.0", () => {
  assert.equal(rowOf(withProbes({ tauriMaxStable: "2.13.1" }), "tauri").state, "blocked");
  assert.equal(rowOf(withProbes({ tauriMaxStable: "2.14.0" }), "tauri").state, "ready");
  assert.equal(rowOf(withProbes({ tauriMaxStable: null }), "tauri").state, "blocked");
});

test("S93-06 is owner-gated while the repository does not resolve", () => {
  assert.equal(rowOf(withProbes({ s9306Repo: false }), "s9306").state, "owner");
  assert.equal(rowOf(withProbes({ s9306Repo: null }), "s9306").state, "blocked");
  assert.equal(rowOf(withProbes({ s9306Repo: true }), "s9306").state, "ready");
});

test("the rows the owner paused stay paused, and #197 names the file on disk", () => {
  for (const id of ["macos", "ios", "bl1", "bl2", "muse197"]) {
    assert.equal(rowOf(withProbes(), id).state, "paused", id);
  }
  assert.match(rowOf(withProbes(), "muse197").blocker, /17 GB/);
});

test("the table lists every row, and the JSON never carries a serial", () => {
  const rows = evaluateRows(withProbes({ phones: [PHONE] }));
  const table = formatTable(rows);
  for (const r of rows) assert.ok(table.includes(r.id), r.id);
  assert.doesNotMatch(JSON.stringify(rows), /serial/i);
});
