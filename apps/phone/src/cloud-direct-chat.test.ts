import { describe, expect, it } from "vitest";
import {
  appendOfflineCloudTurn,
  buildDirectMessages,
  clearSyncedOfflineTurns,
  isCloudKeySyncEnabled,
  loadOfflineCloudQueue,
  loadSyncedCloudKeys,
  pickDirectProvider,
  saveSyncedCloudKeys,
  sendDirectCloudChatClient,
  setCloudKeySyncEnabled,
} from "../www/cloud-direct-chat.js";

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => m.set(k, String(v)),
    removeItem: (k: string) => m.delete(k),
  };
}

describe("cloud-direct-chat (BUILD_PLAN #26)", () => {
  it("stores and clears synced keys when sync toggle changes", () => {
    const s = memStorage();
    expect(isCloudKeySyncEnabled(s)).toBe(true);
    saveSyncedCloudKeys(s, { venice: "vn-1", ignored: "x" });
    expect(loadSyncedCloudKeys(s)).toEqual({ venice: "vn-1" });
    setCloudKeySyncEnabled(s, false);
    expect(isCloudKeySyncEnabled(s)).toBe(false);
    expect(loadSyncedCloudKeys(s)).toEqual({});
  });

  it("queues and clears offline cloud turns for host sync", () => {
    const s = memStorage();
    appendOfflineCloudTurn(s, {
      id: "a",
      prompt: "hi",
      reply: "yo",
      provider: "venice",
      model: "m",
      ts: 1,
    });
    appendOfflineCloudTurn(s, {
      id: "b",
      prompt: "h2",
      reply: "y2",
      provider: "venice",
      model: "m",
      ts: 2,
    });
    expect(loadOfflineCloudQueue(s).map((t: { id: string }) => t.id)).toEqual(["a", "b"]);
    clearSyncedOfflineTurns(s, ["a"]);
    expect(loadOfflineCloudQueue(s).map((t: { id: string }) => t.id)).toEqual(["b"]);
  });

  it("picks preferred provider and sends direct chat completion", async () => {
    const keys = { venice: "vn-k", anthropic: "ant-k" };
    expect(pickDirectProvider(keys, "claude-3-5")?.provider).toBe("anthropic");
    expect(pickDirectProvider(keys, "")?.provider).toBe("venice");
    const msgs = buildDirectMessages(
      [
        { role: "user", text: "prev" },
        { role: "assistant", text: "ok" },
      ],
      "next",
    );
    expect(msgs).toHaveLength(3);
    const out = await sendDirectCloudChatClient({
      keys,
      items: [],
      prompt: "hello",
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            model: "llama-3.3-70b",
            choices: [{ message: { content: "offline reply" } }],
            usage: { prompt_tokens: 4, completion_tokens: 6 },
          }),
          { status: 200 },
        ),
    });
    expect(out.text).toBe("offline reply");
    expect(out.tokens).toBe(10);
  });
});
