import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { startWebhookHttpListener } from "./triggers/webhook-http.js";
import { createRoutineFsWatcher } from "./triggers/fs-watcher.js";
import { runMultiBotDebate } from "./bot-debate.js";

describe("Wave 3 automations & multi-bot orchestration (#122, #124, #125)", () => {
  it("C-002 (#124): mounts POST /hooks/<routineId> with HMAC-SHA256 auth and rejects bad signatures", async () => {
    const fired: string[] = [];
    const srv = await startWebhookHttpListener({
      getSecret: (id) => (id === "r1" ? "topsecret" : undefined),
      onFire: async (id, body) => {
        fired.push(`${id}:${body}`);
        return { ok: true };
      },
    });
    try {
      const payload = JSON.stringify({ event: "deploy" });
      const bad = await fetch(srv.urlFor("r1"), {
        method: "POST",
        headers: { "x-iris-signature": "sha256=deadbeef" },
        body: payload,
      });
      expect(bad.status).toBe(401);

      const sig = createHmac("sha256", "topsecret").update(payload).digest("hex");
      const ok = await fetch(srv.urlFor("r1"), {
        method: "POST",
        headers: { "x-iris-signature": `sha256=${sig}` },
        body: payload,
      });
      expect(ok.status).toBe(200);
      expect(fired).toEqual([`r1:${payload}`]);

      const miss = await fetch(`http://${srv.host}:${srv.port}/other`, { method: "POST" });
      expect(miss.status).toBe(404);
    } finally {
      await srv.close();
    }
  });

  it("C-003 (#125): createRoutineFsWatcher fires debounced callback on file modification", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-fsw-"));
    const fp = join(dir, "watch.txt");
    writeFileSync(fp, "v1", "utf8");
    const hits: string[] = [];
    const watcher = createRoutineFsWatcher({
      debounceMs: 60,
      onChange: (id, p) => hits.push(`${id}:${p}`),
    });
    try {
      watcher.watchPaths([{ routineId: "rt-1", path: fp }]);
      expect(watcher.activeCount).toBe(1);
      await new Promise((r) => setTimeout(r, 80));
      writeFileSync(fp, "v2", "utf8");
      await new Promise((r) => setTimeout(r, 250));
      expect(hits.length).toBeGreaterThanOrEqual(1);
      expect(hits[0]).toContain("rt-1:");
    } finally {
      watcher.closeAll();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("B-032 (#122): runMultiBotDebate runs pro/con rounds and synthesizes consensus", async () => {
    const out = await runMultiBotDebate({
      topic: "Tabs vs spaces",
      mode: "debate",
      rounds: 2,
      bots: [
        { id: "a", name: "Alpha" },
        { id: "b", name: "Beta" },
      ],
      runTurn: async (bot, _prompt, stance) => `${bot.name} argues ${stance}`,
    });
    expect(out.turns).toHaveLength(5);
    expect(out.turns[0]?.stance).toBe("pro");
    expect(out.turns[1]?.stance).toBe("con");
    expect(out.turns[4]?.stance).toBe("synthesis");
    expect(out.consensus).toContain("Alpha argues synthesis");
  });
});
