import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { indexRagFolder, indexRagText, queryRag, synthesizeAudioBriefing } from "./rag-store.js";
import { detectTailscaleMesh, sendWakeOnLan } from "./mesh-wol.js";

describe("P1-9 and P1-10 RAG, audio briefing, mesh, and Wake-on-LAN", () => {
  it("indexes text/folders and retrieves ranked RAG chunks plus audio briefing script", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-rag-"));
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const n = indexRagText(
        "notes.md",
        "Iris supports Tailscale mesh detection and Wake-on-LAN magic packets.",
      );
      expect(n).toBeGreaterThan(0);

      writeFileSync(
        join(dir, "guide.md"),
        "NotebookLM style audio briefings summarize Morning Digest.",
        "utf8",
      );
      const folderRes = indexRagFolder(dir);
      expect(folderRes.files).toBeGreaterThanOrEqual(1);

      const hits = queryRag("Wake-on-LAN magic packets");
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0]?.source).toBe("notes.md");

      const brief = await synthesizeAudioBriefing({
        title: "Morning Digest",
        summary: "- Builds are green\n- Tailscale is online",
        renderAudio: false,
      });
      expect(brief.script).toContain("Alex: Welcome to your Morning Digest briefing.");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("checks Tailscale mesh status cleanly and validates/sends Wake-on-LAN", async () => {
    const mesh = await detectTailscaleMesh();
    expect(typeof mesh.installed).toBe("boolean");

    const bad = await sendWakeOnLan("not-a-mac");
    expect(bad.ok).toBe(false);

    const ok = await sendWakeOnLan("00:11:22:33:44:55", "127.0.0.1", 9);
    expect(ok.ok).toBe(true);
  });
});
