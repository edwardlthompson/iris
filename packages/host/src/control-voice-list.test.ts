import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { createControlHandler, VOICE_STATUS_MS, withinMs } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import type { PairingService } from "./pairing.js";

// One probe can be made to hang, to check that the list is still answered.
const probe = vi.hoisted(() => ({ hang: false }));
vi.mock("./voice-install.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./voice-install.js")>()),
  voiceEngineStatus: async (engineId: string) => {
    if (probe.hang) return new Promise(() => {});
    return {
      engineId,
      installed: true,
      running: false,
      url: "http://127.0.0.1:8880/v1/audio/speech",
    };
  },
}));
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly wire: Array<string | Uint8Array> = [];
  send(data: string | Uint8Array): void {
    this.wire.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
}

const LAN = { headers: { host: "192.168.1.20:7842" }, remote: "192.168.1.50" };
const CODE = "000000";

async function pairedSession(root: string) {
  const pairing = {
    pair: () => ({ ok: true, sessionId: CODE, fingerprint: CODE }),
  } as unknown as PairingService;
  const handle = createControlHandler({ pairing, fingerprint: CODE, stateDir: root });
  const token = await issueDeviceToken(join(root, "devices.json"));
  const ws = new FakeSocket();
  handle.open(ws as unknown as WebSocket, LAN);
  const challenge = ws.wire.find((w): w is string => typeof w === "string") ?? "{}";
  const nonce = String((JSON.parse(challenge) as { nonce?: string }).nonce);
  await handle(
    ws as unknown as WebSocket,
    JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
  );
  return { handle, ws, key: sessionKeyFor(token, nonce) };
}

/** Waits for the voice reply among the frames sent after index `before`, and decodes it. */
async function voiceReply(ws: FakeSocket, before: number, key: Uint8Array, timeout: number) {
  const find = () =>
    ws.wire
      .slice(before)
      .filter((w): w is Uint8Array => w instanceof Uint8Array)
      .map(
        (w) =>
          JSON.parse(openText(key, w)) as { type: string; engines: Array<Record<string, unknown>> },
      )
      .find((m) => m.type === "voice_engines_result");
  await vi.waitFor(() => expect(find()).toBeDefined(), { timeout });
  return find() as { type: string; engines: Array<Record<string, unknown>> };
}

describe("voice_engines_list", () => {
  // Pairings append to pair-timing.jsonl under IRIS_HOME. Keep those writes out of the live Iris folder.
  let savedHome: string | undefined;
  let homeDir: string;
  beforeEach(() => {
    homeDir = mkdtempSync(join(tmpdir(), "iris-voice-home-"));
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = homeDir;
  });
  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(homeDir, { recursive: true, force: true });
  });

  it("answers with the engines and their state", async () => {
    probe.hang = false;
    const root = mkdtempSync(join(tmpdir(), "iris-voice-list-"));
    try {
      const { handle, ws, key } = await pairedSession(root);
      const before = ws.wire.length;
      void handle.binary(
        ws as unknown as WebSocket,
        sealText(key, JSON.stringify({ type: "voice_engines_list" })),
      );
      const reply = await voiceReply(ws, before, key, 5000);
      expect(reply.type).toBe("voice_engines_result");
      expect(reply.engines).toEqual([
        expect.objectContaining({ id: "kokoro", installed: true, running: false }),
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it(
    "still answers when an engine's status probe never finishes",
    async () => {
      probe.hang = true;
      const root = mkdtempSync(join(tmpdir(), "iris-voice-hang-"));
      try {
        const { handle, ws, key } = await pairedSession(root);
        const before = ws.wire.length;
        void handle.binary(
          ws as unknown as WebSocket,
          sealText(key, JSON.stringify({ type: "voice_engines_list" })),
        );
        // The status cap answers at VOICE_STATUS_MS on an idle machine. The wait is wider than the cap because this test
        // checks that the list is answered, not how fast; the cap's own timing is covered by the withinMs tests.
        const reply = await voiceReply(ws, before, key, VOICE_STATUS_MS + 12_000);
        expect(reply.type).toBe("voice_engines_result");
        expect(reply.engines).toEqual([
          expect.objectContaining({ id: "kokoro", installed: false }),
        ]);
      } finally {
        probe.hang = false;
        rmSync(root, { recursive: true, force: true });
      }
    },
    VOICE_STATUS_MS + 15000,
  );
});

describe("withinMs", () => {
  it("returns the fallback when the promise is slower than the limit", async () => {
    await expect(withinMs(new Promise(() => {}), 10, "late")).resolves.toBe("late");
  });
  it("returns the value when it arrives in time, and the fallback when it fails", async () => {
    await expect(withinMs(Promise.resolve("ok"), 1000, "late")).resolves.toBe("ok");
    await expect(withinMs(Promise.reject(new Error("x")), 1000, "late")).resolves.toBe("late");
  });
});
