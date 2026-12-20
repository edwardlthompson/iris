import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  diffJevCapabilities,
  formatNewsInboxEntry,
  isValidCapabilityId,
  parseJevUpstreamDocs,
} from "./lib/jev-parse.mjs";
import { runJevRefresh } from "./refresh-jev.mjs";

const SEED = JSON.parse(
  readFileSync(
    new URL("../packages/host/src/supervisor/jev-capabilities.json", import.meta.url),
    "utf8",
  ),
);

test("jev-parse rejects injection tokens and preserves snapshot on empty upstream docs", () => {
  assert.equal(isValidCapabilityId("jev-1.18.0"), true);
  assert.equal(isValidCapabilityId("nace-ai/drex-max"), true);
  assert.equal(isValidCapabilityId("jev-1.0; rm -rf /"), false);
  assert.equal(isValidCapabilityId("../etc/passwd"), false);

  const emptyRes = parseJevUpstreamDocs({ llmsTxt: "", modelsMd: "", previousSnapshot: SEED });
  assert.equal(emptyRes.ok, false);
  assert.deepEqual(emptyRes.snapshot, SEED);
});

test("refresh-jev detects new model + question type + limits and appends [AGENT][LOCAL] task to NEWS_INBOX", async () => {
  const dir = mkdtempSync(join(tmpdir(), "iris-jev-sync-"));
  try {
    const snapPath = join(dir, "jev-capabilities.json");
    const inboxPath = join(dir, "NEWS_INBOX.md");
    const fixDir = join(dir, "fixtures");
    writeFileSync(snapPath, JSON.stringify(SEED, null, 2), "utf8");
    writeFileSync(inboxPath, "# News Inbox\n", "utf8");

    const { mkdirSync } = await import("node:fs");
    mkdirSync(fixDir, { recursive: true });
    writeFileSync(
      join(fixDir, "models.md"),
      "# Models\n- jev-1.18.0 (paid multimodal)\n- jev-1.15.0 (free multimodal)\n- `evil; rm -rf /` ignored\n",
      "utf8",
    );
    writeFileSync(
      join(fixDir, "api.md"),
      'Supports question types "choice", "score", "noul", "box", "rank". Maximum 12 questions per call. 120 rpm.\n',
      "utf8",
    );

    const out = await runJevRefresh({
      snapshotPath: snapPath,
      inboxPath: inboxPath,
      fixturesDir: fixDir,
      nowIso: "2026-12-20T09:00:00.000Z",
    });

    assert.equal(out.updated, true);
    assert.equal(out.snapshot.paidDefaultModel, "jev-1.18.0");
    assert.equal(out.snapshot.freeDefaultModel, "jev-1.15.0");
    assert.ok(out.snapshot.questionTypes.includes("rank"));
    assert.equal(out.snapshot.limits.maxQuestions, 12);

    const inbox = readFileSync(inboxPath, "utf8");
    assert.ok(inbox.includes("jev-1.18.0"));
    assert.ok(inbox.includes("[AGENT][LOCAL]"));
    assert.ok(!inbox.includes("rm -rf"));

    const diffs = diffJevCapabilities(SEED, out.snapshot);
    assert.ok(formatNewsInboxEntry(diffs, "2026-12-20").includes("- [ ]"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
