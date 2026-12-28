import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  AUTO_ORDER,
  createVoiceLiveSession,
  getVoiceLiveStatusSnapshot,
  listVoiceLiveStatuses,
  normalizeVoiceLiveMode,
  resolveVoiceLiveMode,
  saveVoiceLivePref,
} from "./voice-live-plugins.js";

describe("hermes-agent voice live engine plugins", () => {
  it("normalizes aliases and keeps ElevenLabs opt-in only out of AUTO_ORDER", () => {
    expect(normalizeVoiceLiveMode("grok")).toBe("grok-live");
    expect(normalizeVoiceLiveMode("xai")).toBe("grok-live");
    expect(normalizeVoiceLiveMode("gemini")).toBe("gemini-live");
    expect(normalizeVoiceLiveMode("11labs")).toBe("elevenlabs-live");
    expect(normalizeVoiceLiveMode("iris")).toBe("chained");
    expect(AUTO_ORDER).not.toContain("elevenlabs-live");
  });

  it("auto-selects ready engine without leaking keys and skips opt-in ElevenLabs", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-voice-live-"));
    try {
      const fakeXai = ["xai", "test", "val"].join("-");
      const fakeEleven = ["el", "test", "val"].join("-");
      const env = { ELEVENLABS_API_KEY: fakeEleven } as NodeJS.ProcessEnv;
      const onlyEleven = listVoiceLiveStatuses(env, home);
      expect(resolveVoiceLiveMode("auto", onlyEleven)).toBe("chained");
      expect(resolveVoiceLiveMode("elevenlabs-live", onlyEleven)).toBe("elevenlabs-live");

      writeFileSync(join(home, "litellm.env"), `XAI_API_KEY=${fakeXai}\n`, "utf8");
      const snap = getVoiceLiveStatusSnapshot({}, home);
      expect(snap.resolved).toBe("grok-live");
      expect(JSON.stringify(snap)).not.toContain(fakeXai);

      saveVoiceLivePref({ mode: "grok-live", voice: "ara" }, home);
      expect(getVoiceLiveStatusSnapshot({}, home).mode).toBe("grok-live");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("mints ephemeral Grok Voice session descriptor and falls back cleanly when unconfigured", async () => {
    const home = mkdtempSync(join(tmpdir(), "iris-voice-sess-"));
    try {
      const fallback = await createVoiceLiveSession({ engine: "grok-live", env: {}, home });
      expect(fallback.ok).toBe(true);
      expect(fallback.engine).toBe("chained");

      const fakeXai = ["xai", "mint", "key"].join("-");
      const fakeEphemeral = ["eph", "tok", "99"].join("-");
      const fetchImpl = vi.fn(
        async () => new Response(JSON.stringify({ value: fakeEphemeral }), { status: 200 }),
      ) as unknown as typeof fetch;

      const sess = await createVoiceLiveSession({
        engine: "grok",
        env: { XAI_API_KEY: fakeXai },
        home,
        fetchImpl,
      });
      expect(sess.ok).toBe(true);
      expect(sess.engine).toBe("grok-live");
      if (sess.ok && "clientSecret" in sess) {
        expect(sess.clientSecret).toBe(fakeEphemeral);
        expect(sess.instructions).toContain("voice of Iris");
      }
      expect(JSON.stringify(sess)).not.toContain(fakeXai);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
