import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildProceduralWavBuffer, generateAudioClip } from "./audio-gen.js";
import {
  addTypedMemory,
  consolidateDreamsDigest,
  listTypedMemory,
  readIdentityDoc,
  writeIdentityDoc,
} from "./bot-identity.js";
import { listBotProjects, saveBotProject } from "./bot-projects.js";
import { fetchLiveIcsEvents } from "./connectors/ics.js";
import { isSafePublicUrl, webFetchUrl } from "./pool-web.js";
import {
  emptyUserProfile,
  learnFromUserMessage,
  readEncryptedUserProfile,
  saveEncryptedUserProfile,
} from "./user-profile.js";
// @ts-expect-error ESM phone www helper
import { sandboxBotHtml } from "../../../apps/phone/www/bots-thread-html.js";
// @ts-expect-error ESM phone www helper
import { parseCsvLine } from "../../../apps/phone/www/bot-file-viewer.js";

describe("Section B Wave 2", () => {
  let tmpHome = "";
  const prevHome = process.env.IRIS_HOME;

  beforeEach(() => {
    tmpHome = mkdtempSync(join(tmpdir(), "iris-b2-"));
    process.env.IRIS_HOME = tmpHome;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    rmSync(tmpHome, { recursive: true, force: true });
  });

  it("B-006: user-profile honors detailed pacing and avoids false profanity/bossy flips", () => {
    saveEncryptedUserProfile(emptyUserProfile("default"));
    const longMsg = "Please explain the architecture in detail. ".repeat(10);
    expect(learnFromUserMessage(longMsg)).toBe(true);
    const p1 = readEncryptedUserProfile("default");
    expect(p1.styleFingerprint.pacing).toBe("detailed");
    learnFromUserMessage("Hurry up now and stop talking about damn edge cases");
    const p2 = readEncryptedUserProfile("default");
    expect(p2.styleFingerprint.warmth).not.toBe("bossy_subordinate");
    expect(p2.styleFingerprint.profanityAllowed).toBe(false);
    learnFromUserMessage("Check argus and my baby thunderbird");
    const p3 = readEncryptedUserProfile("default");
    expect(p3.codingGoals.join(" ")).not.toMatch(/trendalgo|argus/i);
  });

  it("B-003 & B-004: identity docs, DREAMS consolidation, and typed memory TTL/dedup", () => {
    writeIdentityDoc("SOUL.md", "Be concise and honest.");
    expect(readIdentityDoc("SOUL.md")).toContain("concise");
    const digest = consolidateDreamsDigest([
      "Likes TypeScript",
      "likes typescript",
      "Prefers pnpm",
    ]);
    expect(digest).toContain("Likes TypeScript");
    expect(digest).toContain("Prefers pnpm");
    expect(digest.match(/likes typescript/gi)?.length).toBe(1);

    const now = 1_000_000;
    addTypedMemory("b1", { tier: "semantic", text: "Fact A", source: "chat", confidence: 0.8 });
    addTypedMemory("b1", { tier: "semantic", text: "fact a", source: "doc", confidence: 0.95 });
    addTypedMemory("b1", {
      tier: "episodic",
      text: "Temp note",
      source: "chat",
      confidence: 0.7,
      expiresAt: now - 10,
    });
    const active = listTypedMemory("b1", now);
    expect(active).toHaveLength(1);
    expect(active[0]?.confidence).toBe(0.95);
    expect(active[0]?.source).toBe("doc");
  });

  it("B-007: bot projects store shared instructions and KB namespaces", () => {
    const saved = saveBotProject({
      id: "alpha",
      name: "Alpha Launch",
      instructions: "Always cite sources.",
      botIds: ["b1", "b2"],
    });
    expect(saved).toHaveLength(1);
    expect(listBotProjects()[0]?.kbNamespace).toBe("project:alpha");
    expect(listBotProjects()[0]?.botIds).toEqual(["b1", "b2"]);
  });

  it("B-022: procedural WAV synthesis emits valid RIFF/WAVE headers for music and sfx", async () => {
    const buf = buildProceduralWavBuffer({ mode: "sfx", prompt: "laser chime", durationSec: 1 });
    expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(buf.subarray(8, 12).toString("ascii")).toBe("WAVE");
    expect(buf.length).toBeGreaterThan(44);
    const clip = await generateAudioClip({ mode: "music", prompt: "calm chord", durationSec: 1 });
    expect(clip.ok).toBe(true);
    expect(clip.mimeType).toBe("audio/wav");
    expect((clip.base64 || "").length).toBeGreaterThan(100);
  });

  it("X-021: SSRF guards block private/CGNAT/IPv6-ULA/mapped addresses and ICS feeds", async () => {
    expect(isSafePublicUrl("http://127.0.0.1:8787/")).toBeNull();
    expect(isSafePublicUrl("http://169.254.169.254/latest/meta-data/")).toBeNull();
    expect(isSafePublicUrl("http://100.64.0.1/status")).toBeNull();
    expect(isSafePublicUrl("http://[fd00::1]/")).toBeNull();
    expect(isSafePublicUrl("http://[fe80::1]/")).toBeNull();
    expect(isSafePublicUrl("http://[::ffff:127.0.0.1]/")).toBeNull();
    expect(isSafePublicUrl("https://example.com/page")?.hostname).toBe("example.com");
    await expect(fetchLiveIcsEvents("http://127.0.0.1:9999/feed.ics")).rejects.toThrow(/public/i);
    await expect(webFetchUrl("http://100.64.0.5/secret")).resolves.toMatch(/rejected/i);
  });

  it("X-020: sandboxBotHtml balances nested divs without breaking out", () => {
    const nested =
      '<div class="botRichMedia"><div><script>alert(1)</script></div></div><p>after</p>';
    const out = sandboxBotHtml(nested);
    expect(out).toContain("sandbox=");
    expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(out).not.toContain("<script>");
    expect(out).toContain("</iframe></div><p>after</p>");
  });

  it("B-039: parseCsvLine honors RFC-4180 quotes and escaped double quotes", () => {
    expect(parseCsvLine('"Smith, Jane","He said ""hi""",42')).toEqual([
      "Smith, Jane",
      'He said "hi"',
      "42",
    ]);
  });
});
